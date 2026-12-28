`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 3.2: Rulebook Sec 8.3 Internal Digital DDS Fallback
// Clock Domain: clk_sys (100.000 MHz), steps on 48 kHz sample_en tick!
//
// Zero extra wires needed (since U24 AD9744 is DNP on NMAMIT boards!):
//   - S8 (sw[7]) UP    : Switches Input_MUX to synthetic 4-ch acoustic engine!
//   - Base healthy tone: 93.75 Hz (1x, ~5624 RPM) + 187.5 Hz (2x) on-axis (0 deg)
//   - S6 (sw[5]) UP    : Injects sustained 2,800 Hz bearing defect arriving from
//                        -40 deg Left (0, 3, 6, 9 sample spatial delay across M0..M3!)
//                        -> proves BOTH Path 1 F8 alarm AND Path 2 TDOA LEDs!
//   - Keypad [9] pulse : Fires a realistic 40 ms broadband LFSR clap impulse
//                        -> proves Layer 3 clap rejection in fallback mode!
// =============================================================================
module dac_adc_fallback (
    input  logic               clk_sys,
    input  logic               rst_sys_n,
    input  logic               sample_en,      // 48 kHz tick
    input  logic               fault_inject,   // S6 (sw[5]) UP -> 2.8 kHz bearing fault @ -40 deg
    input  logic               clap_trigger,   // Keypad [9] pulse -> 40 ms broadband clap

    output logic signed [15:0] fb_ch0,
    output logic signed [15:0] fb_ch1,
    output logic signed [15:0] fb_ch2,
    output logic signed [15:0] fb_ch3,
    output logic               fb_valid
);
    // 64-entry quarter-wave sine LUT (0..90 deg, scaled 0..16383, 0 BRAMs!)
    function automatic logic signed [15:0] sine_lut(input logic [7:0] ph);
        logic [5:0] idx;
        logic [14:0] mag;
        idx = ph[6] ? (~ph[5:0]) : ph[5:0];
        case (idx)
            6'd0:  mag = 15'd0;     6'd1:  mag = 15'd402;   6'd2:  mag = 15'd804;   6'd3:  mag = 15'd1205;
            6'd4:  mag = 15'd1606;  6'd5:  mag = 15'd2006;  6'd6:  mag = 15'd2404;  6'd7:  mag = 15'd2801;
            6'd8:  mag = 15'd3196;  6'd9:  mag = 15'd3590;  6'd10: mag = 15'd3981;  6'd11: mag = 15'd4370;
            6'd12: mag = 15'd4756;  6'd13: mag = 15'd5139;  6'd14: mag = 15'd5520;  6'd15: mag = 15'd5897;
            6'd16: mag = 15'd6270;  6'd17: mag = 15'd6639;  6'd18: mag = 15'd7005;  6'd19: mag = 15'd7366;
            6'd20: mag = 15'd7723;  6'd21: mag = 15'd8076;  6'd22: mag = 15'd8423;  6'd23: mag = 15'd8765;
            6'd24: mag = 15'd9102;  6'd25: mag = 15'd9434;  6'd26: mag = 15'd9760;  6'd27: mag = 15'd10080;
            6'd28: mag = 15'd10394; 6'd29: mag = 15'd10702; 6'd30: mag = 15'd11003; 6'd31: mag = 15'd11297;
            6'd32: mag = 15'd11585; 6'd33: mag = 15'd11866; 6'd34: mag = 15'd12140; 6'd35: mag = 15'd12406;
            6'd36: mag = 15'd12665; 6'd37: mag = 15'd12916; 6'd38: mag = 15'd13160; 6'd39: mag = 15'd13395;
            6'd40: mag = 15'd13623; 6'd41: mag = 15'd13842; 6'd42: mag = 15'd14053; 6'd43: mag = 15'd14256;
            6'd44: mag = 15'd14449; 6'd45: mag = 15'd14635; 6'd46: mag = 15'd14811; 6'd47: mag = 15'd14978;
            6'd48: mag = 15'd15137; 6'd49: mag = 15'd15286; 6'd50: mag = 15'd15426; 6'd51: mag = 15'd15557;
            6'd52: mag = 15'd15679; 6'd53: mag = 15'd15791; 6'd54: mag = 15'd15893; 6'd55: mag = 15'd15986;
            6'd56: mag = 15'd16069; 6'd57: mag = 15'd16143; 6'd58: mag = 15'd16207; 6'd59: mag = 15'd16261;
            6'd60: mag = 15'd16305; 6'd61: mag = 15'd16340; 6'd62: mag = 15'd16364; 6'd63: mag = 15'd16379;
        endcase
        return ph[7] ? (-$signed({1'b0, mag})) : $signed({1'b0, mag});
    endfunction

    // 16-bit phase accumulators (@ 48 kHz: inc = freq * 65536 / 48000)
    //   93.75 Hz -> 128, 187.5 Hz -> 256, 2800 Hz -> 3823
    logic [15:0] ph_1x, ph_2x, ph_brg;
    logic [15:0] lfsr;
    logic [11:0] clap_cnt; // 1920 samples = 40 ms clap impulse

    // 10-tap spatial delay line for fault signal (-40 deg Left: M0=0, M1=3, M2=6, M3=9)
    logic signed [15:0] flt_dl [0:9];

    wire signed [15:0] s_1x  = sine_lut(ph_1x[15:8]) >>> 1;  // ~8192 peak
    wire signed [15:0] s_2x  = sine_lut(ph_2x[15:8]) >>> 3;  // ~2048 peak
    wire signed [15:0] s_brg = sine_lut(ph_brg[15:8]) >>> 1; // ~8192 peak
    wire signed [15:0] s_noise = $signed({lfsr[15], lfsr[15], lfsr[13:0]}); // broadband clap

    wire signed [15:0] healthy_sig = s_1x + s_2x;
    wire signed [15:0] fault_sig   = fault_inject ? (s_brg + (s_noise >>> 2)) : 16'sd0;
    wire signed [15:0] clap_sig    = (clap_cnt != 12'd0) ? s_noise : 16'sd0;

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            ph_1x    <= 16'd0;
            ph_2x    <= 16'd0;
            ph_brg   <= 16'd0;
            lfsr     <= 16'hACE1;
            clap_cnt <= 12'd0;
            for (int i = 0; i < 10; i++) flt_dl[i] <= 16'sd0;
            fb_ch0   <= 16'sd0;
            fb_ch1   <= 16'sd0;
            fb_ch2   <= 16'sd0;
            fb_ch3   <= 16'sd0;
            fb_valid <= 1'b0;
        end else begin
            if (clap_trigger) clap_cnt <= 12'd1920; // 40 ms @ 48 kHz

            fb_valid <= sample_en;
            if (sample_en) begin
                ph_1x  <= ph_1x  + 16'd128;
                ph_2x  <= ph_2x  + 16'd256;
                ph_brg <= ph_brg + 16'd3823;
                lfsr   <= {lfsr[14:0], lfsr[15] ^ lfsr[13] ^ lfsr[12] ^ lfsr[10]};
                if (clap_cnt != 12'd0) clap_cnt <= clap_cnt - 12'd1;

                // Shift spatial fault delay line (-40 deg Left -> M0 leads M3 by 9 samples!)
                flt_dl[0] <= fault_sig;
                for (int i = 1; i < 10; i++) flt_dl[i] <= flt_dl[i-1];

                // Combine healthy + spatially-delayed fault + off-axis clap
                fb_ch0 <= healthy_sig + fault_sig + clap_sig;
                fb_ch1 <= healthy_sig + flt_dl[2] - clap_sig;
                fb_ch2 <= healthy_sig + flt_dl[5] + clap_sig;
                fb_ch3 <= healthy_sig + flt_dl[8] - clap_sig;
            end
        end
    end
endmodule
