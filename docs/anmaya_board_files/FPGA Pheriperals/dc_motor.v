`timescale 1ns / 1ps
module dc_motor_top (
    input  wire dir_sw,          // use a slide switch to pick direction
    output wire dc_motor_in1,
    output wire dc_motor_in2
);
    assign dc_motor_in1 = dir_sw;
    assign dc_motor_in2 = ~dir_sw;   // opposite level -> forward/reverse
endmodule
