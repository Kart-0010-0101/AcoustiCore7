`timescale 1ns / 1ps
module stepper_top #(
    parameter STEP_TICKS = 12_000_000   // 5 ms/step -> ~50 RPM @ 24 MHz
)(
    input  wire clk_24mhz,
    output reg [3:0] stepper_sig        // SIG1..SIG4
);
    reg [9:0] por = 10'h3FF;
    always @(posedge clk_24mhz) if (por != 0) por <= por - 1;
    wire rst = (por != 0);

    reg [23:0] tick = 0;
    reg  [1:0] step = 0;

    always @(posedge clk_24mhz) begin
        if (rst) begin
            tick <= 0; step <= 0; stepper_sig <= 4'b0000;
        end else begin
            case (step)
                2'd0: stepper_sig <= 4'b1100;
                2'd1: stepper_sig <= 4'b0110;
                2'd2: stepper_sig <= 4'b0011;
                2'd3: stepper_sig <= 4'b1001;
            endcase
            if (tick >= STEP_TICKS - 1) begin tick <= 0; step <= step + 1; end
            else tick <= tick + 1;
        end
    end
endmodule
