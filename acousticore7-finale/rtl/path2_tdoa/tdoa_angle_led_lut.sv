`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 3.1b: TDOA Lag -> Angle (-60..+60 deg) & 8-LED LUT
// Maps signed lag (-14 .. +14) from 10 cm ULA @ 48 kHz to:
//   - angle_deg [7:0] : signed degrees (-60 .. +60, exact asin(lag/14) clamped)
//   - led_onehot [7:0]: 8 onboard LEDs (LED1=-60 deg Left .. LED4/5=0 deg .. LED8=+60 deg Right)
// =============================================================================
module tdoa_angle_led_lut (
    input  logic signed [4:0] best_lag,
    input  logic              signal_active,

    output logic signed [7:0] angle_deg,
    output logic        [7:0] led_onehot
);
    always_comb begin
        // Exact asin(lag / 14.0) rounded to integer degrees, clamped to [-60, +60]
        unique case (best_lag)
            -5'sd14, -5'sd13: angle_deg = -8'sd60;
            -5'sd12:          angle_deg = -8'sd59;
            -5'sd11:          angle_deg = -8'sd52;
            -5'sd10:          angle_deg = -8'sd46;
            -5'sd9:           angle_deg = -8'sd40;
            -5'sd8:           angle_deg = -8'sd35;
            -5'sd7:           angle_deg = -8'sd30;
            -5'sd6:           angle_deg = -8'sd25;
            -5'sd5:           angle_deg = -8'sd21;
            -5'sd4:           angle_deg = -8'sd17;
            -5'sd3:           angle_deg = -8'sd12;
            -5'sd2:           angle_deg = -8'sd8;
            -5'sd1:           angle_deg = -8'sd4;
             5'sd0:           angle_deg =  8'sd0;
             5'sd1:           angle_deg =  8'sd4;
             5'sd2:           angle_deg =  8'sd8;
             5'sd3:           angle_deg =  8'sd12;
             5'sd4:           angle_deg =  8'sd17;
             5'sd5:           angle_deg =  8'sd21;
             5'sd6:           angle_deg =  8'sd25;
             5'sd7:           angle_deg =  8'sd30;
             5'sd8:           angle_deg =  8'sd35;
             5'sd9:           angle_deg =  8'sd40;
             5'sd10:          angle_deg =  8'sd46;
             5'sd11:          angle_deg =  8'sd52;
             5'sd12:          angle_deg =  8'sd59;
            default:          angle_deg = (best_lag < 0) ? -8'sd60 : 8'sd60;
        endcase

        // 8-LED physical bearing bar (15 deg/LED from -60 to +60 deg!)
        if (!signal_active) begin
            led_onehot = 8'b0001_1000; // Soft center idle marker when quiet
        end else if (angle_deg <= -8'sd45) begin
            led_onehot = 8'b0000_0001; // LED1: Far Left (-60..-45 deg)
        end else if (angle_deg <= -8'sd30) begin
            led_onehot = 8'b0000_0010; // LED2: Left (-45..-30 deg)
        end else if (angle_deg <= -8'sd15) begin
            led_onehot = 8'b0000_0100; // LED3: Mid-Left (-30..-15 deg)
        end else if (angle_deg <   8'sd0) begin
            led_onehot = 8'b0000_1000; // LED4: Center-Left (-15..0 deg)
        end else if (angle_deg ==  8'sd0) begin
            led_onehot = 8'b0001_1000; // LED4+LED5: Exact 0 deg Center!
        end else if (angle_deg <=  8'sd15) begin
            led_onehot = 8'b0001_0000; // LED5: Center-Right (0..+15 deg)
        end else if (angle_deg <=  8'sd30) begin
            led_onehot = 8'b0010_0000; // LED6: Mid-Right (+15..+30 deg)
        end else if (angle_deg <=  8'sd45) begin
            led_onehot = 8'b0100_0000; // LED7: Right (+30..+45 deg)
        end else begin
            led_onehot = 8'b1000_0000; // LED8: Far Right (+45..+60 deg)
        end
    end
endmodule
