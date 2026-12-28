`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 3.3.1: 2.0 s Async SRAM Black-Box Ring Buffer
// Target IC: Anmaya U3 IS61WV25616EDBLL (256K x 16-bit, 10 ns Async SRAM).
// Clock Domain: clk_sys (100.000 MHz).
//
// Specs:
//   - Decimates 48 kHz -> 24 kHz (captures all 4 DC-blocked channels = 96K words/s)
//   - Circular ring of RING_WORDS = 192,000 words (0x00000 .. 0x2EDFF) = exact 2.000 s!
//   - CRITICAL: sram_ub_n (P8) = 0 and sram_lb_n (T7) = 0 ALWAYS!
//   - Conservative 50 ns (5-cycle) async write & read FSM -> rock-solid signal integrity
//   - On freeze_req (F8 fault or [C] dump): records POST_WORDS (48,000 = 0.5 s), then
//     freezes (1.5 s pre-fault + 0.5 s post-fault) and serves sequential reads to SD dumper!
//   - Never stalls Path 1 or Path 2!
// =============================================================================
module sram_blackbox_ctrl #(
    parameter int unsigned RING_WORDS = 192_000, // 2.0 s @ 4-ch 24 kHz (48K frames * 4)
    parameter int unsigned POST_WORDS =  48_000  // 0.5 s post-trigger capture
)(
    input  logic               clk_sys,
    input  logic               rst_sys_n,

    // 48 kHz 4-channel DC-blocked audio (internally decimated 2x -> 24 kHz)
    input  logic signed [15:0] ch0,
    input  logic signed [15:0] ch1,
    input  logic signed [15:0] ch2,
    input  logic signed [15:0] ch3,
    input  logic               sample_en,

    // Freeze & Resume controls
    input  logic               freeze_req,   // Trigger post-capture + freeze (F8 or [C])
    input  logic               resume_req,   // Resume ring recording ([D] ACK when idle)

    // Sequential read port for sd_spi_dumper (active when sram_frozen == 1)
    input  logic               rd_req,
    input  logic        [17:0] rd_idx,       // 0 .. RING_WORDS-1 (oldest -> newest)
    output logic        [15:0] rd_data,
    output logic               rd_valid,

    // Status outputs
    output logic               sram_frozen,
    output logic               post_capturing,

    // Physical U3 IS61WV25616EDBLL pins
    output logic        [17:0] sram_a,
    output logic        [15:0] sram_d_out,
    input  logic        [15:0] sram_d_in,
    output logic               sram_d_oe,
    output logic               sram_ce_n,
    output logic               sram_oe_n,
    output logic               sram_we_n,
    output logic               sram_ub_n,
    output logic               sram_lb_n
);
    // MANDATORY: tie UB_n & LB_n LOW for full 16-bit word access!
    assign sram_ub_n = 1'b0;
    assign sram_lb_n = 1'b0;

    typedef enum logic [2:0] {
        S_IDLE     = 3'd0,
        S_WR_SETUP = 3'd1,
        S_WR_LOW0  = 3'd2,
        S_WR_LOW1  = 3'd3,
        S_WR_HOLD  = 3'd4,
        S_RD_SETUP = 3'd5,
        S_RD_WAIT  = 3'd6,
        S_RD_LATCH = 3'd7
    } sram_st_t;

    sram_st_t    st;
    logic        decim_tog;
    logic [15:0] wr_buf [0:3];
    logic        wr_pend;
    logic [1:0]  wr_ch_idx;

    logic [17:0] wr_ptr;
    logic [17:0] post_cnt;

    // Wrapped physical address for sequential oldest->newest readout
    wire [18:0] rd_sum      = {1'b0, wr_ptr} + {1'b0, rd_idx};
    wire [17:0] rd_phys_addr = (rd_sum >= RING_WORDS[18:0])
                               ? (rd_sum - RING_WORDS[18:0])
                               : rd_sum[17:0];

    always_ff @(posedge clk_sys or negedge rst_sys_n) begin
        if (!rst_sys_n) begin
            st             <= S_IDLE;
            decim_tog      <= 1'b0;
            for (int i = 0; i < 4; i++) wr_buf[i] <= 16'd0;
            wr_pend        <= 1'b0;
            wr_ch_idx      <= 2'd0;
            wr_ptr         <= 18'd0;
            post_cnt       <= 18'd0;
            sram_frozen    <= 1'b0;
            post_capturing <= 1'b0;
            sram_a         <= 18'd0;
            sram_d_out     <= 16'd0;
            sram_d_oe      <= 1'b0;
            sram_ce_n      <= 1'b1;
            sram_oe_n      <= 1'b1;
            sram_we_n      <= 1'b1;
            rd_data        <= 16'd0;
            rd_valid       <= 1'b0;
        end else begin
            rd_valid <= 1'b0;

            // Freeze / Resume state management
            if (freeze_req && !sram_frozen && !post_capturing) begin
                post_capturing <= 1'b1;
                post_cnt       <= 18'd0;
            end else if (resume_req && sram_frozen && st == S_IDLE) begin
                sram_frozen    <= 1'b0;
                post_capturing <= 1'b0;
                wr_pend        <= 1'b0;
            end

            // Capture every 2nd 48 kHz sample (24 kHz) when not frozen
            if (sample_en && !sram_frozen) begin
                decim_tog <= ~decim_tog;
                if (decim_tog) begin
                    wr_buf[0] <= ch0;
                    wr_buf[1] <= ch1;
                    wr_buf[2] <= ch2;
                    wr_buf[3] <= ch3;
                    wr_pend   <= 1'b1;
                    wr_ch_idx <= 2'd0;
                end
            end

            // Conservative 50 ns Async SRAM Access FSM
            unique case (st)
                S_IDLE: begin
                    sram_ce_n <= 1'b1;
                    sram_oe_n <= 1'b1;
                    sram_we_n <= 1'b1;
                    sram_d_oe <= 1'b0;

                    if (sram_frozen && rd_req) begin
                        sram_a    <= rd_phys_addr;
                        sram_ce_n <= 1'b0;
                        sram_oe_n <= 1'b0;
                        st        <= S_RD_SETUP;
                    end else if (!sram_frozen && wr_pend) begin
                        sram_a     <= wr_ptr;
                        sram_d_out <= wr_buf[wr_ch_idx];
                        sram_d_oe  <= 1'b1;
                        sram_ce_n  <= 1'b0;
                        st         <= S_WR_SETUP;
                    end
                end

                // Async Write: 10 ns setup -> 20 ns WE_n low -> 10 ns hold
                S_WR_SETUP: begin
                    sram_we_n <= 1'b0;
                    st        <= S_WR_LOW0;
                end
                S_WR_LOW0: begin
                    st <= S_WR_LOW1;
                end
                S_WR_LOW1: begin
                    sram_we_n <= 1'b1;
                    st        <= S_WR_HOLD;
                end
                S_WR_HOLD: begin
                    sram_ce_n <= 1'b1;
                    sram_d_oe <= 1'b0;

                    // Advance circular write pointer
                    if (wr_ptr >= RING_WORDS - 1)
                        wr_ptr <= 18'd0;
                    else
                        wr_ptr <= wr_ptr + 18'd1;

                    // Track 0.5 s post-trigger countdown
                    if (post_capturing) begin
                        if (post_cnt >= POST_WORDS - 1) begin
                            post_capturing <= 1'b0;
                            sram_frozen    <= 1'b1;
                            wr_pend        <= 1'b0;
                        end else begin
                            post_cnt <= post_cnt + 18'd1;
                        end
                    end

                    if (wr_ch_idx == 2'd3) begin
                        wr_pend <= 1'b0;
                    end else begin
                        wr_ch_idx <= wr_ch_idx + 2'd1;
                    end
                    st <= S_IDLE;
                end

                // Async Read: 30 ns access (> 10 ns tAA) -> latch cleanly
                S_RD_SETUP: st <= S_RD_WAIT;
                S_RD_WAIT:  st <= S_RD_LATCH;
                S_RD_LATCH: begin
                    rd_data   <= sram_d_in;
                    rd_valid  <= 1'b1;
                    sram_ce_n <= 1'b1;
                    sram_oe_n <= 1'b1;
                    st        <= S_IDLE;
                end

                default: st <= S_IDLE;
            endcase
        end
    end
endmodule
