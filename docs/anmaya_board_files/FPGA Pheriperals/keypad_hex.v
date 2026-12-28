`timescale 1ns / 1ps

module hex2bin(hex, bin);
    input  [15:0] hex;
    output reg [3:0] bin;
    always @ (*) begin
        case (hex)
            16'b0000000000000001: bin=4'b0000;
            16'b0000000000000010: bin=4'b0001;
            16'b0000000000000100: bin=4'b0010;
            16'b0000000000001000: bin=4'b0011;
            16'b0000000000010000: bin=4'b0100;
            16'b0000000000100000: bin=4'b0101;
            16'b0000000001000000: bin=4'b0110;
            16'b0000000010000000: bin=4'b0111;
            16'b0000000100000000: bin=4'b1000;
            16'b0000001000000000: bin=4'b1001;
            16'b0000010000000000: bin=4'b1010;
            16'b0000100000000000: bin=4'b1011;
            16'b0001000000000000: bin=4'b1100;
            16'b0010000000000000: bin=4'b1101;
            16'b0100000000000000: bin=4'b1110;
            16'b1000000000000000: bin=4'b1111;
            default : bin=4'b0000;
        endcase
    end
endmodule

module hex_keypad_top (
    input  wire clk_24mhz,
    input  wire SW0, SW1, SW2, SW3, SW4, SW5, SW6, SW7,
    input  wire SW8, SW9, SWA, SWB, SWC, SWD, SWE, SWF,
    output reg  [7:0] led
);
    // SW0 -> hex bit0 (value 0) ... SWF -> hex bit15 (value 15)
    wire [15:0] btn = {SWF,SWE,SWD,SWC,SWB,SWA,SW9,SW8,
                        SW7,SW6,SW5,SW4,SW3,SW2,SW1,SW0};

    // 2-stage sync + debounce (only exact one-hot patterns decode;
    // anything else, incl. no press or multi-press, falls to default 0000)
    reg [15:0] btn_sync0, btn_sync1, btn_stable;
    reg [19:0] db_cnt = 0;

    always @(posedge clk_24mhz) begin
        btn_sync0 <= btn;
        btn_sync1 <= btn_sync0;
        if (db_cnt < 20'd240000)      // ~10 ms @ 24 MHz
            db_cnt <= db_cnt + 1;
        else begin
            db_cnt <= 0;
            btn_stable <= btn_sync1;
        end
    end

    wire [3:0] hex_val;
    hex2bin u_hex2bin (.hex(btn_stable), .bin(hex_val));

    always @(*) led = {4'b0000, hex_val};
endmodule
