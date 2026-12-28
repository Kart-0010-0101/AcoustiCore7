`timescale 1ns / 1ps
module lcd16x2_top (
    input  wire clk_24mhz,
    output reg  lcd_rs,
    output reg  lcd_en,
    output wire lcd_rw,
    output reg  [7:0] lcd_d
);
    assign lcd_rw = 1'b0;

    reg [23:0] delay = 0;
    reg  [6:0] state = 0;

    always @(posedge clk_24mhz) begin
        delay <= delay + 1;
        if (delay == 24'd2_500_000) begin   // ~100 ms
            delay <= 0;
            case (state)
                0:  begin lcd_rs<=0; lcd_d<=8'h38; lcd_en<=1; state<=1; end
                1:  begin lcd_en<=0;                state<=2; end
                2:  begin lcd_rs<=0; lcd_d<=8'h0C; lcd_en<=1; state<=3; end
                3:  begin lcd_en<=0;                state<=4; end
                4:  begin lcd_rs<=0; lcd_d<=8'h06; lcd_en<=1; state<=5; end
                5:  begin lcd_en<=0;                state<=6; end
                6:  begin lcd_rs<=0; lcd_d<=8'h01; lcd_en<=1; state<=7; end
                7:  begin lcd_en<=0;                state<=8; end
                8:  begin lcd_rs<=0; lcd_d<=8'h80; lcd_en<=1; state<=9; end
                9:  begin lcd_en<=0;                state<=10; end
                10: begin lcd_rs<=1; lcd_d<="H"; lcd_en<=1; state<=11; end
                11: begin lcd_en<=0;             state<=12; end
                12: begin lcd_rs<=1; lcd_d<="E"; lcd_en<=1; state<=13; end
                13: begin lcd_en<=0;             state<=14; end
                14: begin lcd_rs<=1; lcd_d<="L"; lcd_en<=1; state<=15; end
                15: begin lcd_en<=0;             state<=16; end
                16: begin lcd_rs<=1; lcd_d<="L"; lcd_en<=1; state<=17; end
                17: begin lcd_en<=0;             state<=18; end
                18: begin lcd_rs<=1; lcd_d<="O"; lcd_en<=1; state<=19; end
                19: begin lcd_en<=0;             state<=20; end
                20: begin lcd_rs<=1; lcd_d<=" "; lcd_en<=1; state<=21; end
                21: begin lcd_en<=0;             state<=22; end
                22: begin lcd_rs<=1; lcd_d<="A"; lcd_en<=1; state<=23; end
                23: begin lcd_en<=0;             state<=24; end
                24: begin lcd_rs<=1; lcd_d<="N"; lcd_en<=1; state<=25; end
                25: begin lcd_en<=0;             state<=26; end
                26: begin lcd_rs<=1; lcd_d<="M"; lcd_en<=1; state<=27; end
                27: begin lcd_en<=0;             state<=28; end
                28: begin lcd_rs<=1; lcd_d<="A"; lcd_en<=1; state<=29; end
                29: begin lcd_en<=0;             state<=30; end
                30: begin lcd_rs<=1; lcd_d<="Y"; lcd_en<=1; state<=31; end
                31: begin lcd_en<=0;             state<=32; end
                32: begin lcd_rs<=1; lcd_d<="A"; lcd_en<=1; state<=33; end
                33: begin lcd_en<=0;             state<=34; end
                34: begin lcd_rs<=0; lcd_d<=8'hC0; lcd_en<=1; state<=35; end
                35: begin lcd_en<=0;                state<=36; end
                36: begin lcd_rs<=1; lcd_d<="T"; lcd_en<=1; state<=37; end
                37: begin lcd_en<=0;             state<=38; end
                38: begin lcd_rs<=1; lcd_d<="E"; lcd_en<=1; state<=39; end
                39: begin lcd_en<=0;             state<=40; end
                40: begin lcd_rs<=1; lcd_d<="C"; lcd_en<=1; state<=41; end
                41: begin lcd_en<=0;             state<=42; end
                42: begin lcd_rs<=1; lcd_d<="H"; lcd_en<=1; state<=43; end
                43: begin lcd_en<=0;             state<=44; end
                44: begin lcd_rs<=1; lcd_d<="N"; lcd_en<=1; state<=45; end
                45: begin lcd_en<=0;             state<=46; end
                46: begin lcd_rs<=1; lcd_d<="O"; lcd_en<=1; state<=47; end
                47: begin lcd_en<=0;             state<=48; end
                48: begin lcd_rs<=1; lcd_d<="L"; lcd_en<=1; state<=49; end
                49: begin lcd_en<=0;             state<=50; end
                50: begin lcd_rs<=1; lcd_d<="O"; lcd_en<=1; state<=51; end
                51: begin lcd_en<=0;             state<=52; end
                52: begin lcd_rs<=1; lcd_d<="G"; lcd_en<=1; state<=53; end
                53: begin lcd_en<=0;             state<=54; end
                54: begin lcd_rs<=1; lcd_d<="I"; lcd_en<=1; state<=55; end
                55: begin lcd_en<=0;             state<=56; end
                56: begin lcd_rs<=1; lcd_d<="E"; lcd_en<=1; state<=57; end
                57: begin lcd_en<=0;             state<=58; end
                58: begin lcd_rs<=1; lcd_d<="S"; lcd_en<=1; state<=59; end
                59: begin lcd_en<=0;             state<=60; end
                60: begin lcd_rs<=1; lcd_d<="!"; lcd_en<=1; state<=61; end
                61: begin lcd_en<=0;             state<=61; end
                default: state <= 61;
            endcase
        end
    end
endmodule
