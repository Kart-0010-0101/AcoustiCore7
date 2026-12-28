`timescale 1ns / 1ps
module seg7_max7219_top (
    input  wire clk_24mhz,
    output reg  seg_cs,     // 7SEG_LOAD
    output reg  seg_clk,
    output reg  seg_din
);
    // ~48 Hz count tick
    reg [19:0] timer_count = 0;
    reg        count_tick  = 0;
    always @(posedge clk_24mhz) begin
        if (timer_count < 500_000) timer_count <= timer_count + 1;
        else begin timer_count <= 0; count_tick <= ~count_tick; end
    end

    reg [13:0] count_9999 = 0;
    reg  [3:0] d0=0, d1=0, d2=0, d3=0;
    always @(posedge count_tick) begin
        if (count_9999 >= 9999) begin count_9999<=0; d0<=0; d1<=0; d2<=0; d3<=0; end
        else begin
            count_9999 <= count_9999 + 1;
            if (d0==9) begin d0<=0;
                if (d1==9) begin d1<=0;
                    if (d2==9) begin d2<=0; d3<=d3+1; end
                    else d2<=d2+1;
                end else d1<=d1+1;
            end else d0<=d0+1;
        end
    end

    reg [4:0] tick_div = 0;
    wire seg_tick = (tick_div == 23);   // ~1 MHz SPI tick
    always @(posedge clk_24mhz)
        tick_div <= seg_tick ? 0 : tick_div + 1;

    reg [5:0]  state = 0;
    reg [15:0] shift = 0;
    reg [2:0]  digit = 0;

    always @(posedge clk_24mhz) begin
        if (seg_tick) begin
            if (state == 0) begin
                seg_cs <= 0; seg_clk <= 0;
                case (digit)
                    0: shift <= 16'h0C01;  // normal op
                    1: shift <= 16'h09FF;  // decode mode B all digits
                    2: shift <= 16'h0A08;  // intensity mid
                    3: shift <= 16'h0B03;  // scan limit = 4 digits
                    4: shift <= {8'h01, 1'b1, 3'b000, d0};
                    5: shift <= {8'h02, 1'b1, 3'b000, d1};
                    6: shift <= {8'h03, 1'b1, 3'b000, d2};
                    7: shift <= {8'h04, 1'b1, 3'b000, d3};
                endcase
                state <= 1;
            end else if (state <= 32) begin
                if (state[0]==1) begin seg_din <= shift[15]; seg_clk <= 0; end
                else begin seg_clk <= 1; shift <= {shift[14:0], 1'b0}; end
                state <= state + 1;
            end else begin
                seg_cs <= 1; seg_clk <= 0;
                digit <= (digit < 7) ? digit + 1 : 3'd4;
                state <= 0;
            end
        end
    end
endmodule
