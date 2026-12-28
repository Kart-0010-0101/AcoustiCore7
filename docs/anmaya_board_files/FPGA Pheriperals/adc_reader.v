`timescale 1ns / 1ps
// Simple continuous SPI ADC background reader (generic MCP3xxx-style).
// Bit-bang, ~1 MHz SCK. Reads a 12-bit dummy channel-0 conversion.
module adc_reader_top (
    input  wire clk_24mhz,
    output reg  adc_cs,
    output reg  spi_sck,
    output reg  spi_mosi,
    input  wire spi_miso,
    output reg [11:0] adc_value
);
    reg [4:0] tick_div = 0;
    wire tick = (tick_div == 23);   // ~1 MHz tick
    always @(posedge clk_24mhz)
        tick_div <= tick ? 0 : tick_div + 1;

    reg [5:0]  state = 0;
    reg [11:0] shift  = 0;
    reg [15:0] delay  = 0;

    always @(posedge clk_24mhz) begin
        if (tick) begin
            if (state == 0) begin
                adc_cs <= 1; spi_sck <= 0; spi_mosi <= 0;
                if (delay < 1000) delay <= delay + 1;
                else begin delay <= 0; state <= 1; end
            end else if (state <= 34) begin
                adc_cs <= 0;
                if (state[0] == 1) begin
                    spi_sck <= 0;
                    case (state)
                        1: spi_mosi <= 1'b1;   // start bit
                        3: spi_mosi <= 1'b1;   // single-ended
                        5: spi_mosi <= 1'b0;   // channel select bits
                        7: spi_mosi <= 1'b1;
                        default: spi_mosi <= 1'b0;
                    endcase
                end else begin
                    spi_sck <= 1;
                    if (state >= 12 && state <= 34)
                        shift <= {shift[10:0], spi_miso};
                end
                state <= state + 1;
            end else begin
                adc_cs <= 1; spi_sck <= 0; state <= 0;
                adc_value <= shift;
            end
        end
    end
endmodule
