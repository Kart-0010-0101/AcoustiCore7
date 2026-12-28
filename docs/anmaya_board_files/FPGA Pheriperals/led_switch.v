`timescale 1ns / 1ps
module led_switch_top (
    input  wire [7:0] SS,   // Slide switches SS0-SS7
    output wire [7:0] led   // LED1-LED8
);
    assign led = SS;  // switch N -> LED N direct passthrough
endmodule
