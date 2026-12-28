`timescale 1ns / 1ps
module dac_sine_top (
    input  wire clk_24mhz,
    output wire dac_clk,
    output wire dac_mode,
    output reg  [13:0] dac_d
);
    assign dac_clk  = clk_24mhz;
    assign dac_mode = 1'b0;   // unsigned binary

    reg [4:0] idx   = 0;
    reg [9:0] timer = 0;
    always @(posedge clk_24mhz) begin
        if (timer < 749) timer <= timer + 1;
        else begin timer <= 0; idx <= idx + 1; end
    end

    always @(*) begin
        case (idx)
             0: dac_d = 14'd8192;   1: dac_d = 14'd9790;
             2: dac_d = 14'd11321;  3: dac_d = 14'd12743;
             4: dac_d = 14'd13984;  5: dac_d = 14'd14999;
             6: dac_d = 14'd15753;  7: dac_d = 14'd16226;
             8: dac_d = 14'd16383;  9: dac_d = 14'd16226;
            10: dac_d = 14'd15753; 11: dac_d = 14'd14999;
            12: dac_d = 14'd13984; 13: dac_d = 14'd12743;
            14: dac_d = 14'd11321; 15: dac_d = 14'd9790;
            16: dac_d = 14'd8192;  17: dac_d = 14'd6594;
            18: dac_d = 14'd5063;  19: dac_d = 14'd3641;
            20: dac_d = 14'd2400;  21: dac_d = 14'd1385;
            22: dac_d = 14'd631;   23: dac_d = 14'd158;
            24: dac_d = 14'd0;     25: dac_d = 14'd158;
            26: dac_d = 14'd631;   27: dac_d = 14'd1385;
            28: dac_d = 14'd2400;  29: dac_d = 14'd3641;
            30: dac_d = 14'd5063;  31: dac_d = 14'd6594;
            default: dac_d = 14'd8192;
        endcase
    end
endmodule
