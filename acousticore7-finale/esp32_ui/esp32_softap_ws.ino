// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 4.2.1: ESP32-C3 SoftAP + SPI Slave WebSocket Bridge
// Target Board : Anmaya Compact Board onboard ESP32-C3-MINI-1 (USB-C J9)
// Arduino Core : Official Espressif esp32 (2.0.x or 3.x) — ZERO external libraries!
//   Board      : "ESP32C3 Dev Module" (Flash Mode: DIO, USB CDC On Boot: Enabled)
//   Buttons    : Hold BOOT (SW18) -> tap NRST (SW19) -> release BOOT to flash via J9!
//
// Strict Standalone Boundary:
//   - Performs ZERO DSP! All FFT, frequency masking (w_k), L1 scoring, TDOA,
//     and SRAM recording execute 100% inside the Artix-7 FPGA.
//   - Powering off or holding SW19 (ESP32 reset) leaves the FPGA 100% operational.
//
// Verified Hardware SPI Pinout (COMPACT BOARD USER MANUAL Sec 2.7 & 3.7):
//   - GPIO4 = SPIm_MISO (FPGA G14)
//   - GPIO5 = SPIm_SCK  (FPGA G11)
//   - GPIO6 = ESP_CS    (FPGA F14, active-low)
//   - GPIO7 = SPIm_MOSI (FPGA G12)
// =============================================================================

#include <WiFi.h>
#include <driver/spi_slave.h>
#include <mbedtls/sha1.h>
#include <mbedtls/base64.h>
#include "index_html.h"

// Wi-Fi SoftAP Credentials (Zero-Internet Local Bench Network)
static const char* AP_SSID = "AcoustiCore-7";
static const char* AP_PASS = "acousti7"; // 8+ chars WPA2

// Hardware SPI2_HOST Pins (Anmaya Compact Board)
static constexpr int PIN_SPI_MISO = 4;
static constexpr int PIN_SPI_SCK  = 5;
static constexpr int PIN_SPI_CS   = 6;
static constexpr int PIN_SPI_MOSI = 7;

static constexpr size_t FRAME_LEN = 144;
static constexpr int    MAX_WS    = 4;

// DMA-aligned 144-byte SPI buffers (144 is divisible by 4 -> clean ESP32-C3 DMA!)
WORD_ALIGNED_ATTR static uint8_t spi_rx_buf[FRAME_LEN];
WORD_ALIGNED_ATTR static uint8_t spi_tx_buf[FRAME_LEN];

// Thread-safe shared telemetry & outgoing FPGA command queue
static SemaphoreHandle_t g_mtx = nullptr;
static uint8_t  g_latest_frame[FRAME_LEN];
static uint32_t g_frame_seq       = 0;
static uint32_t g_last_valid_ms   = 0;

static uint8_t  g_cmd_buf[FRAME_LEN];
static uint8_t  g_cmd_repeats     = 0; // Send queued command twice to survive 1-frame edge

static WiFiServer g_server(80);
static WiFiClient g_ws_clients[MAX_WS];
static bool       g_ws_active[MAX_WS] = {false};

// -----------------------------------------------------------------------------
// CRC-8-ATM (poly 0x07, init 0x00) — exact bit-match with FPGA spim_esp32_adc_arbiter.sv!
// -----------------------------------------------------------------------------
static uint8_t crc8_atm(const uint8_t* data, size_t len) {
  uint8_t c = 0x00;
  for (size_t i = 0; i < len; i++) {
    c ^= data[i];
    for (int b = 0; b < 8; b++) {
      c = (c & 0x80) ? (uint8_t)((c << 1) ^ 0x07) : (uint8_t)(c << 1);
    }
  }
  return c;
}

// Queue a validated MISO command for the next FPGA SPI poll
static void queue_fpga_cmd(const uint8_t* payload, size_t len) {
  if (len == 0 || len > FRAME_LEN) return;
  if (xSemaphoreTake(g_mtx, pdMS_TO_TICKS(20)) == pdTRUE) {
    memset(g_cmd_buf, 0, FRAME_LEN);
    memcpy(g_cmd_buf, payload, len);
    g_cmd_repeats = 2; // Repeat across 2 SPI polls (FPGA idempotently applies on CRC match)
    xSemaphoreGive(g_mtx);
  }
}

// -----------------------------------------------------------------------------
// FreeRTOS Task: Continuous 144-Byte Full-Duplex SPI Slave Receiver
// -----------------------------------------------------------------------------
static void spi_slave_task(void* arg) {
  (void)arg;
  while (true) {
    memset(spi_tx_buf, 0, FRAME_LEN);
    if (xSemaphoreTake(g_mtx, pdMS_TO_TICKS(5)) == pdTRUE) {
      if (g_cmd_repeats > 0) {
        memcpy(spi_tx_buf, g_cmd_buf, FRAME_LEN);
        g_cmd_repeats--;
      }
      xSemaphoreGive(g_mtx);
    }

    spi_slave_transaction_t t;
    memset(&t, 0, sizeof(t));
    t.length    = FRAME_LEN * 8;
    t.tx_buffer = spi_tx_buf;
    t.rx_buffer = spi_rx_buf;

    esp_err_t ret = spi_slave_transmit(SPI2_HOST, &t, pdMS_TO_TICKS(150));
    if (ret == ESP_OK && t.trans_len >= FRAME_LEN * 8) {
      if (spi_rx_buf[0] == 0xAA && spi_rx_buf[1] == 0x55) {
        uint8_t calc = crc8_atm(&spi_rx_buf[2], 141);
        if (calc == spi_rx_buf[143]) {
          if (xSemaphoreTake(g_mtx, pdMS_TO_TICKS(5)) == pdTRUE) {
            memcpy(g_latest_frame, spi_rx_buf, FRAME_LEN);
            g_frame_seq++;
            g_last_valid_ms = millis();
            xSemaphoreGive(g_mtx);
          }
        }
      }
    }
  }
}

// -----------------------------------------------------------------------------
// Minimal Zero-Dependency RFC 6455 WebSocket Helpers (Built-in mbedtls!)
// -----------------------------------------------------------------------------
static String compute_ws_accept(const String& key) {
  String combined = key + "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
  uint8_t sha1_out[20];
#if ESP_ARDUINO_VERSION_MAJOR >= 3
  mbedtls_sha1((const unsigned char*)combined.c_str(), combined.length(), sha1_out);
#else
  mbedtls_sha1_ret((const unsigned char*)combined.c_str(), combined.length(), sha1_out);
#endif
  unsigned char b64[64];
  size_t olen = 0;
  mbedtls_base64_encode(b64, sizeof(b64), &olen, sha1_out, 20);
  b64[olen] = '\0';
  return String((char*)b64);
}

static void ws_send_binary(WiFiClient& c, const uint8_t* data, size_t len) {
  if (!c.connected()) return;
  uint8_t hdr[4];
  size_t hlen = 0;
  hdr[0] = 0x82; // FIN + Binary frame
  if (len < 126) {
    hdr[1] = (uint8_t)len;
    hlen = 2;
  } else {
    hdr[1] = 126;
    hdr[2] = (uint8_t)(len >> 8);
    hdr[3] = (uint8_t)(len & 0xFF);
    hlen = 4;
  }
  c.write(hdr, hlen);
  c.write(data, len);
}

// Parse incoming masked WebSocket binary command from browser
static void ws_poll_client(int idx) {
  WiFiClient& c = g_ws_clients[idx];
  if (!c.connected()) {
    c.stop();
    g_ws_active[idx] = false;
    return;
  }
  if (c.available() < 2) return;

  uint8_t b0 = c.read();
  uint8_t b1 = c.read();
  uint8_t opcode = b0 & 0x0F;
  bool masked = (b1 & 0x80) != 0;
  uint16_t plen = b1 & 0x7F;

  if (plen == 126) {
    unsigned long t0 = millis();
    while (c.available() < 2 && millis() - t0 < 50) delay(1);
    if (c.available() < 2) return;
    plen = ((uint16_t)c.read() << 8) | c.read();
  } else if (plen == 127) {
    c.stop();
    g_ws_active[idx] = false;
    return;
  }

  uint8_t mask[4] = {0, 0, 0, 0};
  if (masked) {
    unsigned long t0 = millis();
    while (c.available() < 4 && millis() - t0 < 50) delay(1);
    if (c.available() < 4) return;
    for (int i = 0; i < 4; i++) mask[i] = c.read();
  }

  if (plen > 256) {
    c.stop();
    g_ws_active[idx] = false;
    return;
  }

  uint8_t buf[256];
  size_t got = 0;
  unsigned long t0 = millis();
  while (got < plen && millis() - t0 < 100) {
    int avail = c.available();
    if (avail > 0) {
      int n = c.read(buf + got, min((size_t)avail, (size_t)(plen - got)));
      if (n > 0) got += n;
    } else {
      delay(1);
    }
  }
  if (got < plen) return;
  if (masked) {
    for (size_t i = 0; i < plen; i++) buf[i] ^= mask[i & 3];
  }

  if (opcode == 0x08) { // Close
    c.stop();
    g_ws_active[idx] = false;
  } else if (opcode == 0x09) { // Ping -> Pong
    uint8_t pong[2] = {0x8A, 0x00};
    c.write(pong, 2);
  } else if (opcode == 0x02 && plen >= 5) {
    // Browser sends raw FPGA command packet: [0x55, 0xAA, cmd_id, ...args..., crc8]
    if (buf[0] == 0x55 && buf[1] == 0xAA) {
      uint8_t cmd_id = buf[2];
      if (cmd_id == 0x01 && plen == 132) {
        if (crc8_atm(&buf[2], 129) == buf[131]) queue_fpga_cmd(buf, 132);
      } else if ((cmd_id == 0x02 || cmd_id == 0x03 || cmd_id == 0x04) && plen == 5) {
        if (crc8_atm(&buf[2], 2) == buf[4]) queue_fpga_cmd(buf, 5);
      }
    }
  }
}

static void send_html_page(WiFiClient& c, const char* html, size_t len) {
  c.print("HTTP/1.1 200 OK\r\n"
          "Content-Type: text/html; charset=utf-8\r\n"
          "Cache-Control: no-cache\r\n"
          "Connection: close\r\n"
          "Content-Length: ");
  c.print(len);
  c.print("\r\n\r\n");
  const size_t chunk = 1024;
  for (size_t off = 0; off < len; off += chunk) {
    size_t n = min(chunk, len - off);
    c.write((const uint8_t*)(html + off), n);
    yield();
  }
}

static void handle_new_client(WiFiClient client) {
  client.setTimeout(500);
  String reqLine = client.readStringUntil('\n');
  reqLine.trim();
  if (reqLine.length() == 0) {
    client.stop();
    return;
  }

  bool is_ws = false;
  String ws_key = "";
  while (client.connected()) {
    String h = client.readStringUntil('\n');
    h.trim();
    if (h.length() == 0) break;
    if (h.startsWith("Upgrade:") || h.startsWith("upgrade:")) {
      if (h.indexOf("websocket") >= 0 || h.indexOf("WebSocket") >= 0) is_ws = true;
    } else if (h.startsWith("Sec-WebSocket-Key:") || h.startsWith("sec-websocket-key:")) {
      ws_key = h.substring(h.indexOf(':') + 1);
      ws_key.trim();
    }
  }

  if (is_ws && ws_key.length() > 0 && reqLine.indexOf(" /ws") >= 0) {
    String accept = compute_ws_accept(ws_key);
    client.print("HTTP/1.1 101 Switching Protocols\r\n"
                 "Upgrade: websocket\r\n"
                 "Connection: Upgrade\r\n"
                 "Sec-WebSocket-Accept: " + accept + "\r\n\r\n");
    int slot = -1;
    for (int i = 0; i < MAX_WS; i++) {
      if (!g_ws_active[i] || !g_ws_clients[i].connected()) {
        slot = i;
        break;
      }
    }
    if (slot < 0) slot = 0; // Evict oldest slot if > 4 browsers connected
    if (g_ws_active[slot]) g_ws_clients[slot].stop();
    g_ws_clients[slot] = client;
    g_ws_clients[slot].setNoDelay(true);
    g_ws_active[slot] = true;
    return;
  }

  if (reqLine.startsWith("GET /intro")) {
    static const char INTRO_STUB[] =
      "<!doctype html><html><head><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
      "<title>AcoustiCore-7 Intro</title><style>body{margin:0;background:#0d0f12;color:#eef1f5;font:15px/1.5 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh}"
      ".c{max-width:520px;padding:32px;background:#13161b;border:1px solid rgba(255,255,255,.08);border-radius:14px}"
      "a{display:inline-block;margin-top:16px;padding:10px 16px;background:#eef1f5;color:#0d0f12;border-radius:8px;text-decoration:none;font-weight:500}</style></head>"
      "<body><div class=c><h2 style='margin:0 0 8px;font-weight:500'>AcoustiCore-7 3D Showcase (/intro)</h2>"
      "<p style='color:#98a2b3;margin:0'>Interactive 3D scroll showcase loads in Task 4.2.3. Open the live Artix-7 FPGA Spectrum Analyzer below.</p>"
      "<a href='/'>Open Live Analyzer</a></div></body></html>";
    send_html_page(client, INTRO_STUB, sizeof(INTRO_STUB) - 1);
  } else {
    send_html_page(client, INDEX_HTML, sizeof(INDEX_HTML) - 1);
  }
  delay(2);
  client.stop();
}

void setup() {
  Serial.begin(115200);
  delay(200);
  Serial.println("\n[AcoustiCore-7] Booting ESP32-C3 SoftAP + SPI Slave Bridge...");

  g_mtx = xSemaphoreCreateMutex();
  memset(g_latest_frame, 0, FRAME_LEN);

  // 1. Configure Hardware SPI2_HOST Slave (Mode 0, DMA enabled)
  spi_bus_config_t buscfg;
  memset(&buscfg, 0, sizeof(buscfg));
  buscfg.mosi_io_num   = PIN_SPI_MOSI;
  buscfg.miso_io_num   = PIN_SPI_MISO;
  buscfg.sclk_io_num   = PIN_SPI_SCK;
  buscfg.quadwp_io_num = -1;
  buscfg.quadhd_io_num = -1;
  buscfg.max_transfer_sz = FRAME_LEN;

  spi_slave_interface_config_t slvcfg;
  memset(&slvcfg, 0, sizeof(slvcfg));
  slvcfg.mode          = 0;
  slvcfg.spics_io_num  = PIN_SPI_CS;
  slvcfg.queue_size    = 2;
  slvcfg.flags         = 0;

  gpio_set_pull_mode((gpio_num_t)PIN_SPI_MOSI, GPIO_PULLUP_ONLY);
  gpio_set_pull_mode((gpio_num_t)PIN_SPI_SCK,  GPIO_PULLUP_ONLY);
  gpio_set_pull_mode((gpio_num_t)PIN_SPI_CS,   GPIO_PULLUP_ONLY);

  esp_err_t err = spi_slave_initialize(SPI2_HOST, &buscfg, &slvcfg, SPI_DMA_CH_AUTO);
  Serial.printf("[SPI] spi_slave_initialize = %d\n", (int)err);

  // 2. Start Zero-Internet SoftAP at 192.168.4.1
  WiFi.mode(WIFI_AP);
  WiFi.softAP(AP_SSID, AP_PASS, 6, 0, 4);
  Serial.printf("[WiFi] SoftAP SSID=%s PASS=%s IP=%s\n",
                AP_SSID, AP_PASS, WiFi.softAPIP().toString().c_str());

  g_server.begin();
  g_server.setNoDelay(true);

  // 3. Launch SPI Slave FreeRTOS task
  xTaskCreate(spi_slave_task, "fpga_spi", 4096, nullptr, 5, nullptr);
}

void loop() {
  // Accept new HTTP / WebSocket connections
  WiFiClient incoming = g_server.available();
  if (incoming) {
    handle_new_client(incoming);
  }

  // Poll incoming commands from all active WebSocket clients
  for (int i = 0; i < MAX_WS; i++) {
    if (g_ws_active[i]) ws_poll_client(i);
  }

  // Push fresh 144-byte FPGA frames to WebSocket clients whenever sequence advances (~15 Hz)
  static uint32_t last_sent_seq = 0;
  uint8_t local_frame[FRAME_LEN];
  bool has_new = false;

  if (xSemaphoreTake(g_mtx, pdMS_TO_TICKS(2)) == pdTRUE) {
    if (g_frame_seq != last_sent_seq) {
      memcpy(local_frame, g_latest_frame, FRAME_LEN);
      last_sent_seq = g_frame_seq;
      has_new = true;
    }
    xSemaphoreGive(g_mtx);
  }

  if (has_new) {
    for (int i = 0; i < MAX_WS; i++) {
      if (g_ws_active[i] && g_ws_clients[i].connected()) {
        ws_send_binary(g_ws_clients[i], local_frame, FRAME_LEN);
      }
    }
  }
  delay(2);
}
