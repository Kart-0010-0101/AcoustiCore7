`timescale 1ns / 1ps
module pmod_test_top (
    input  wire clk_24mhz,
    output reg [15:0] pmod
);
    reg [23:0] div = 0;
    always @(posedge clk_24mhz) begin
        div <= div + 1;
        if (div == 0)
            pmod <= (pmod == 0) ? 16'h0001 : {pmod[14:0], pmod[15]};
    end
endmodule
