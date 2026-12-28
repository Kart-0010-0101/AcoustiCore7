`timescale 1ns / 1ps
// =============================================================================
// AcoustiCore-7 (PSI_03) | Task 3.3.1 + 3.3.2 Self-Checking Testbench
// Verifies BOTH sram_blackbox_ctrl (async IS61WV25616EDBLL model, ub_n=0, lb_n=0,
// wrap-around ring + post-trigger freeze) AND sd_spi_dumper (SDHC SPI BFM:
// CMD0 -> CMD8 -> CMD55 -> ACMD41 -> CMD24) with bit-exact word verification!
// =============================================================================
module tb_sram_sd_3_3;
    logic clk_sys   = 1'b0;
    logic rst_sys_n = 1'b0;
    always #5.0 clk_sys = ~clk_sys; // 100 MHz

    // Scaled small ring (512 words = 2 sectors of 256 words) for instant sim!
    localparam int unsigned SIM_RING_WORDS = 512;
    localparam int unsigned SIM_POST_WORDS = 128;
    localparam int unsigned SIM_SECTORS    = 2;

    logic signed [15:0] ch0, ch1, ch2, ch3;
    logic               sample_en = 1'b0;
    logic               freeze_req = 1'b0, resume_req = 1'b0;

    logic               sram_rd_req, sram_rd_valid;
    logic        [17:0] sram_rd_idx;
    logic        [15:0] sram_rd_data;
    logic               sram_frozen, post_capturing;

    logic        [17:0] sram_a;
    logic        [15:0] sram_d_out, sram_d_in;
    logic               sram_d_oe, sram_ce_n, sram_oe_n, sram_we_n, sram_ub_n, sram_lb_n;

    logic               dump_start = 1'b0, dump_busy, dump_done, sd_err;
    logic               sd_sck, sd_cmd, sd_d0, sd_d3;

    sram_blackbox_ctrl #(
        .RING_WORDS (SIM_RING_WORDS),
        .POST_WORDS (SIM_POST_WORDS)
    ) u_sram (
        .clk_sys        (clk_sys),
        .rst_sys_n      (rst_sys_n),
        .ch0            (ch0), .ch1 (ch1), .ch2 (ch2), .ch3 (ch3),
        .sample_en      (sample_en),
        .freeze_req     (freeze_req),
        .resume_req     (resume_req),
        .rd_req         (sram_rd_req),
        .rd_idx         (sram_rd_idx),
        .rd_data        (sram_rd_data),
        .rd_valid       (sram_rd_valid),
        .sram_frozen    (sram_frozen),
        .post_capturing (post_capturing),
        .sram_a         (sram_a),
        .sram_d_out     (sram_d_out),
        .sram_d_in      (sram_d_in),
        .sram_d_oe      (sram_d_oe),
        .sram_ce_n      (sram_ce_n),
        .sram_oe_n      (sram_oe_n),
        .sram_we_n      (sram_we_n),
        .sram_ub_n      (sram_ub_n),
        .sram_lb_n      (sram_lb_n)
    );

    sd_spi_dumper #(
        .START_SECTOR (32'd2048),
        .NUM_SECTORS  (SIM_SECTORS),
        .SLOW_DIV     (4),
        .FAST_DIV     (2)
    ) u_sd (
        .clk_sys       (clk_sys),
        .rst_sys_n     (rst_sys_n),
        .dump_start    (dump_start),
        .dump_busy     (dump_busy),
        .dump_done     (dump_done),
        .sd_err        (sd_err),
        .sram_rd_req   (sram_rd_req),
        .sram_rd_idx   (sram_rd_idx),
        .sram_rd_data  (sram_rd_data),
        .sram_rd_valid (sram_rd_valid),
        .sd_sck        (sd_sck),
        .sd_cmd        (sd_cmd),
        .sd_d0         (sd_d0),
        .sd_d3         (sd_d3)
    );

    // 1. Realistic Async IS61WV25616EDBLL Behavioral Model
    logic [15:0] ext_sram [0:1023];
    always @(*) begin
        if (!sram_ce_n && !sram_we_n && !sram_ub_n && !sram_lb_n)
            ext_sram[sram_a[9:0]] = sram_d_out;
    end
    assign sram_d_in = (!sram_ce_n && !sram_oe_n && sram_we_n) ? ext_sram[sram_a[9:0]] : 16'hZZZZ;

    // 2. Minimal SDHC SPI Slave BFM (handles CMD0, CMD8, CMD55, ACMD41, CMD24)
    byte         sd_captured [0:1023];
    int          sd_cap_idx  = 0;
    logic [7:0]  rx_shift    = 8'hFF;
    logic [7:0]  tx_shift    = 8'hFF;
    int          bit_i       = 0;
    logic [7:0]  cmd_bytes [0:5];
    int          cmd_pos     = 0;
    int          bfm_mode    = 0; // 0=cmd, 1=resp_queue, 2=wait_token, 3=rx_512, 4=rx_crc
    logic [7:0]  resp_q [0:7];
    int          resp_len    = 0;
    int          resp_ptr    = 0;
    int          data_cnt    = 0;

    assign sd_d0 = sd_d3 ? 1'b1 : tx_shift[7];

    always @(posedge sd_sck) begin
        if (!sd_d3) begin
            rx_shift = {rx_shift[6:0], sd_cmd};
            bit_i++;
            if (bit_i == 8) begin
                bit_i = 0;
                if (bfm_mode == 0) begin
                    if (cmd_pos == 0 && (rx_shift[7:6] == 2'b01)) begin
                        cmd_bytes[0] = rx_shift;
                        cmd_pos      = 1;
                    end else if (cmd_pos > 0) begin
                        cmd_bytes[cmd_pos] = rx_shift;
                        cmd_pos++;
                        if (cmd_pos == 6) begin
                            cmd_pos = 0;
                            case (cmd_bytes[0])
                                8'h40: begin resp_q[0]=8'h01; resp_len=1; resp_ptr=0; bfm_mode=1; end
                                8'h48: begin resp_q[0]=8'h01; resp_q[1]=0; resp_q[2]=0; resp_q[3]=1; resp_q[4]=8'hAA; resp_len=5; resp_ptr=0; bfm_mode=1; end
                                8'h77: begin resp_q[0]=8'h01; resp_len=1; resp_ptr=0; bfm_mode=1; end
                                8'h69: begin resp_q[0]=8'h00; resp_len=1; resp_ptr=0; bfm_mode=1; end
                                8'h58: begin resp_q[0]=8'h00; resp_len=1; resp_ptr=0; bfm_mode=1; end
                                default: begin resp_q[0]=8'h05; resp_len=1; resp_ptr=0; bfm_mode=1; end
                            endcase
                        end
                    end
                end else if (bfm_mode == 1) begin
                    // Response byte just finished clocking out
                    if (resp_ptr >= resp_len) begin
                        bfm_mode = (cmd_bytes[0] == 8'h58) ? 2 : 0;
                    end
                end else if (bfm_mode == 2) begin
                    if (rx_shift == 8'hFE) begin
                        data_cnt = 0;
                        bfm_mode = 3;
                    end
                end else if (bfm_mode == 3) begin
                    if (sd_cap_idx < 1024) sd_captured[sd_cap_idx] = rx_shift;
                    sd_cap_idx++;
                    data_cnt++;
                    if (data_cnt == 512) begin
                        data_cnt = 0;
                        bfm_mode = 4;
                    end
                end else if (bfm_mode == 4) begin
                    data_cnt++;
                    if (data_cnt == 2) begin
                        resp_q[0] = 8'h05; // Data accepted!
                        resp_q[1] = 8'hFF; // Busy done!
                        resp_len  = 2;
                        resp_ptr  = 0;
                        bfm_mode  = 1;
                        cmd_bytes[0] = 8'h00;
                    end
                end
            end
        end
    end

    always @(negedge sd_sck or posedge sd_d3) begin
        if (sd_d3) begin
            tx_shift <= 8'hFF;
        end else if (bit_i == 0) begin
            if (bfm_mode == 1 && resp_ptr < resp_len) begin
                tx_shift <= resp_q[resp_ptr];
                resp_ptr++;
            end else begin
                tx_shift <= 8'hFF;
            end
        end else begin
            tx_shift <= {tx_shift[6:0], 1'b1};
        end
    end

    // Push 200 decimated frames (800 words > 512 ring -> forces wrap-around!), freeze, dump!
    int w_seq = 1;
    task automatic push_48k_pair();
        begin
            // 2x 48 kHz samples -> 1x 24 kHz SRAM 4-word write!
            for (int p = 0; p < 2; p++) begin
                ch0 = w_seq[15:0];
                ch1 = (w_seq + 1);
                ch2 = (w_seq + 2);
                ch3 = (w_seq + 3);
                @(posedge clk_sys); sample_en <= 1'b1;
                @(posedge clk_sys); sample_en <= 1'b0;
                repeat (30) @(posedge clk_sys);
            end
            w_seq += 4;
        end
    endtask

    int mismatch = 0;
    logic [15:0] got_w, exp_w;

    initial begin
        ch0=0; ch1=0; ch2=0; ch3=0;
        rst_sys_n = 1'b0;
        repeat (10) @(posedge clk_sys);
        rst_sys_n = 1'b1;
        repeat (5) @(posedge clk_sys);

        if (sram_ub_n !== 1'b0 || sram_lb_n !== 1'b0)
            $fatal(1, "[FAIL] sram_ub_n / sram_lb_n must be permanently 0!");

        // Record 150 frames (600 words -> wraps 512-word ring!), then trigger freeze!
        for (int i = 0; i < 150; i++) push_48k_pair();
        @(posedge clk_sys); freeze_req <= 1'b1;
        @(posedge clk_sys); freeze_req <= 1'b0;

        // Feed post-trigger frames until sram_frozen asserts (128 words = 32 frames)
        for (int i = 0; i < 40 && !sram_frozen; i++) push_48k_pair();
        if (!sram_frozen)
            $fatal(1, "[FAIL] SRAM did not freeze after post-trigger capture!");

        // Trigger microSD raw-sector dump!
        @(posedge clk_sys); dump_start <= 1'b1;
        @(posedge clk_sys); dump_start <= 1'b0;
        wait (dump_done || sd_err);
        #200;

        if (sd_err || !dump_done)
            $fatal(1, "[FAIL] SD SPI dumper failed (sd_err=%0d, dump_done=%0d)!", sd_err, dump_done);

        // Verify ALL 512 words (1024 bytes) dumped to microSD are bit-exact oldest->newest!
        // Last written word was (w_seq - 1), so oldest of 512 words is (w_seq - 512)!
        for (int i = 0; i < 512; i++) begin
            got_w = {sd_captured[2*i+1], sd_captured[2*i]};
            exp_w = (w_seq - 512 + i);
            if (got_w !== exp_w) begin
                if (mismatch < 5)
                    $display("[MISMATCH] word %0d: got 0x%04h, exp 0x%04h", i, got_w, exp_w);
                mismatch++;
            end
        end

        $display("[TB 3.3] Captured %0d bytes across %0d SD sectors, mismatches = %0d",
                 sd_cap_idx, SIM_SECTORS, mismatch);
        if (mismatch != 0 || sd_cap_idx != 1024)
            $fatal(1, "[FAIL] SRAM -> microSD data integrity check failed!");

        $display("[PASS] Task 3.3.1 (2.0s Async SRAM) & Task 3.3.2 (J6 microSD SPI Dumper) 100%% VERIFIED!");
        $finish;
    end
endmodule
