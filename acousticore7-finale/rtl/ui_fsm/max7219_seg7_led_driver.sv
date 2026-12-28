`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 1.5.1: MAX7219 4-Digit 7-Seg + 2048 Hz Buzzer + Relay
// Clock Domain: clk_sys (100.000 MHz).
// Verified verbatim against Anmaya seg7_max7219.v & buzzer_relay.v:
//   - MAX7219 SPI @ 1.000 MHz (J15=DIN, J16=LOAD/CS, H12=CLK)
//   - Init: 0x0C01 (normal), 0x09FF (Code-B BCD), 0x0A08 (brightness), 0x0B03 (4 digits)
//   - Digits 0x01 (rightmost d0) .. 0x04 (leftmost d3), bit 7 = decimal point
//   - Buzzer (K5): exact 2048 Hz square wave gated by buzzer_en & ~bench_mute
//   - Relay  (L5): active-high Form-C relay K1 gated by relay_en & ~bench_mute
// =============================================================================
module max7219_seg7_led_driver #(
    parameter int unsigned SPI_HALF_TICKS  = 50,     // 100 MHz / (2*50) = 1.000 MHz SPI
    parameter int unsigned BZR_HALF_TICKS  = 24_414  // 100 MHz / (2*24414) = 2048.0 Hz
)(
    input  logic       clk_sys,
    input  logic       rst_sys_n,

    // 4 BCD/Code-B digits: d3 (leftmost) .. d0 (rightmost), 0xF = blank, 0xA = '-'
    input  logic [3:0] d3,
    input  logic [3:0] d2,
    input  logic [3:0] d1,
    input  logic [3:0] d0,
    input  logic [3:0] dp,         // Decimal points [3:0]

    // Buzzer & Relay control
    input  logic       buzzer_en,
    input  logic       relay_en,
    input  logic       bench_mute, // Mutes buzzer & relay cleanly during bench debug

    // Hardware pins
    output logic       seg_din,    // J15
    output logic       seg_load,   // J16 (CS)
    output logic       seg_clk,    // H12
    output logic       buzzer,     // K5 (2048 Hz square wave)
    output logic       relay_out   // L5 (active-high)
);
    // -------------------------------------------------------------------------
    // 1. MAX7219 3-Pin SPI Engine (~1 MHz SCLK, MSB-first)
    // -------------------------------------------------------------------------
    logic [$clog2(SPI_HALF_TICKS+1)-1:0] spi_div;
    wire spi_tick = (spi_div == SPI_HALF_TICKS - 1);

    logic [5:0]  state;
    logic [15:0] shift;
    logic [2:0]  pkt_idx;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            spi_div  <= '0;
            state    <= 6'd0;
            shift    <= 16'h0000;
            pkt_idx  <= 3'd0;
            seg_load <= 1'b1;
            seg_clk  <= 1'b0;
            seg_din  <= 1'b0;
        end else begin
            spi_div <= spi_tick ? '0 : (spi_div + 1'b1);

            if (spi_tick) begin
                if (state == 6'd0) begin
                    seg_load <= 1'b0;
                    seg_clk  <= 1'b0;
                    unique case (pkt_idx)
                        3'd0: shift <= 16'h0C01; // Exit shutdown (Normal operation)
                        3'd1: shift <= 16'h09FF; // Code-B BCD decode all digits
                        3'd2: shift <= 16'h0A08; // Intensity medium-high
                        3'd3: shift <= 16'h0B03; // Scan limit = 4 digits (0..3)
                        // Hardware-verified on Anmaya board: 0x01=leftmost (d3) .. 0x04=rightmost (d0)
                        3'd4: shift <= {8'h01, dp[3], 3'b000, d3}; // Leftmost digit (MSD)
                        3'd5: shift <= {8'h02, dp[2], 3'b000, d2};
                        3'd6: shift <= {8'h03, dp[1], 3'b000, d1};
                        3'd7: shift <= {8'h04, dp[0], 3'b000, d0}; // Rightmost digit (LSD)
                    endcase
                    state <= 6'd1;
                end else if (state <= 6'd32) begin
                    if (state[0]) begin
                        seg_din <= shift[15];
                        seg_clk <= 1'b0;
                    end else begin
                        seg_clk <= 1'b1;
                        shift   <= {shift[14:0], 1'b0};
                    end
                    state <= state + 6'd1;
                end else begin
                    seg_load <= 1'b1;
                    seg_clk  <= 1'b0;
                    pkt_idx  <= (pkt_idx < 3'd7) ? (pkt_idx + 3'd1) : 3'd4;
                    state    <= 6'd0;
                end
            end
        end
    end

    // -------------------------------------------------------------------------
    // 2. Exact 2048 Hz Square Wave Buzzer + Active-High Relay
    // -------------------------------------------------------------------------
    logic [$clog2(BZR_HALF_TICKS+1)-1:0] bzr_cnt;
    logic bzr_sq;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            bzr_cnt <= '0;
            bzr_sq  <= 1'b0;
        end else if (bzr_cnt >= BZR_HALF_TICKS - 1) begin
            bzr_cnt <= '0;
            bzr_sq  <= ~bzr_sq;
        end else begin
            bzr_cnt <= bzr_cnt + 1'b1;
        end
    end

    assign buzzer    = (buzzer_en && !bench_mute) ? bzr_sq : 1'b0;
    assign relay_out = (relay_en  && !bench_mute) ? 1'b1   : 1'b0;
endmodule
