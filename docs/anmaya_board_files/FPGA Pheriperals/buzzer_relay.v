`timescale 1ns / 1ps
module clock_divider_2048Hz (
    input  wire clk_in,
    input  wire reset,
    output reg  clk_out
);
    reg [12:0] counter;
    always @(posedge clk_in or posedge reset) begin
        if (reset) begin counter <= 0; clk_out <= 0; end
        else if (counter == 13'd5858) begin counter <= 0; clk_out <= ~clk_out; end
        else counter <= counter + 1'b1;
    end
endmodule

module buzzer_relay_top (
    input  wire clk_24mhz,
    output wire buzzer,     // BZR_OUT
    output reg  relay_in    // RLY_IN
);
    reg [26:0] timer_1hz = 0;
    reg        toggle_1hz = 0;
    always @(posedge clk_24mhz) begin
        if (timer_1hz < 23_999_999) timer_1hz <= timer_1hz + 1;
        else begin timer_1hz <= 0; toggle_1hz <= ~toggle_1hz; end
    end
    always @(*) relay_in = toggle_1hz;

    wire buzzer_tone;
    clock_divider_2048Hz gen (.clk_in(clk_24mhz), .reset(1'b0), .clk_out(buzzer_tone));
    assign buzzer = toggle_1hz ? buzzer_tone : 1'b0;  // 1 Hz gated 2048 Hz beep
endmodule
