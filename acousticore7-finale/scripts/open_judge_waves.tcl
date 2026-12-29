# ==============================================================================
# AcoustiCore-7 (PSI_03) | One-Click Judge Demo: Open Project + All 3 Waveforms
# Project built by scripts/build_gate4_ws.tcl -> bitstreams/acousticore7_gate4_ws_xc7a15t.bit
# Opens 3 separate Vivado waveform tabs simultaneously with key signals & radices!
# ==============================================================================
set script_dir [file dirname [file normalize [info script]]]
set root_dir   [file normalize [file join $script_dir ".."]]
set proj_xpr   [file join $root_dir "vivado_proj" "acousticore7.xpr"]

puts "INFO: Opening AcoustiCore-7 Gate 4 project: $proj_xpr"
open_project $proj_xpr

proc add_sig_safe {path {radix ""}} {
    if {[catch {set w [add_wave $path]} err]} {
        puts "WARN: Could not add signal $path ($err)"
        return
    }
    if {$radix ne "" && $w ne ""} {
        catch {set_property radix $radix [get_waves $w]}
    }
}

proc open_wave_tab {title wdb_path sig_specs} {
    if {![file exists $wdb_path]} {
        puts "ERROR: Waveform DB not found: $wdb_path"
        return
    }
    puts "INFO: Opening waveform tab [$title] -> $wdb_path"
    if {[catch {open_wave_database $wdb_path} err]} {
        puts "ERROR: Failed to open $wdb_path ($err)"
        return
    }
    catch {create_wave_config $title}
    foreach spec $sig_specs {
        lassign $spec sig radix
        add_sig_safe $sig $radix
    }
    catch {wave_zoom_full}
}

# 1) Path 1 MVP (LEARN + Clap Reject + F8 Bearing Fault + 500 Hz Mask 99.5% drop)
open_wave_tab "Path1_MVP_2_1" \
    [file join $root_dir "verification" "phase2_mvp" "2.1_path1_mvp_scorer" "vivado_waves" "path1_mvp_2_1.wdb"] \
    {
        {/tb_gate2_mvp_path1/learn_req          ""}
        {/tb_gate2_mvp_path1/learn_active       ""}
        {/tb_gate2_mvp_path1/baseline_valid     ""}
        {/tb_gate2_mvp_path1/rpm_est            unsigned}
        {/tb_gate2_mvp_path1/dom_freq_hz        unsigned}
        {/tb_gate2_mvp_path1/l1_score           unsigned}
        {/tb_gate2_mvp_path1/l1_thresh          unsigned}
        {/tb_gate2_mvp_path1/persist_cnt        unsigned}
        {/tb_gate2_mvp_path1/fault_latched      ""}
        {/tb_gate2_mvp_path1/fault_type         unsigned}
        {/tb_gate2_mvp_path1/mask_wr_en         ""}
        {/tb_gate2_mvp_path1/custom_mask_active ""}
        {/tb_gate2_mvp_path1/mask_crc8          hex}
    }

# 2) Path 2 TDOA + Rulebook Sec 8.3 DDS (-40 / 0 / +40 deg -> lags -9 / 0 / +9 -> L2 / L4+L5 / L7)
open_wave_tab "Path2_TDOA_DDS_3" \
    [file join $root_dir "verification" "phase3_hw" "3.1_3.2_tdoa_dds" "vivado_waves" "tdoa_dds_3.wdb"] \
    {
        {/tb_tdoa_dds_3/sel_fallback ""}
        {/tb_tdoa_dds_3/fault_inject ""}
        {/tb_tdoa_dds_3/clap_trigger ""}
        {/tb_tdoa_dds_3/dc_ch0       signed}
        {/tb_tdoa_dds_3/dc_ch3       signed}
        {/tb_tdoa_dds_3/best_lag     signed}
        {/tb_tdoa_dds_3/angle_deg    signed}
        {/tb_tdoa_dds_3/led_onehot   binary}
    }

# 3) Shared SPIm 2 MHz + CRC-8 Mask Commit (corrupt CRC rejected, valid mask echoed)
open_wave_tab "SPIm_Mask_4_1" \
    [file join $root_dir "verification" "phase4_ws_ui" "4.1_spim_mask" "vivado_waves" "spim_mask_4_1.wdb"] \
    {
        {/tb_spim_mask_4_1/adc_cs           ""}
        {/tb_spim_mask_4_1/esp_cs           ""}
        {/tb_spim_mask_4_1/spi_sck          ""}
        {/tb_spim_mask_4_1/spi_mosi         ""}
        {/tb_spim_mask_4_1/spi_miso         ""}
        {/tb_spim_mask_4_1/mask_wr_en       ""}
        {/tb_spim_mask_4_1/mask_wr_addr     unsigned}
        {/tb_spim_mask_4_1/mask_wr_w        unsigned}
        {/tb_spim_mask_4_1/cmd_mask_updated ""}
        {/tb_spim_mask_4_1/active_mask_crc8 hex}
        {/tb_spim_mask_4_1/cmd_steer_wr     ""}
        {/tb_spim_mask_4_1/cmd_steer_val    unsigned}
    }

puts "======================================================================"
puts "READY: All 3 Judge Waveforms opened alongside acousticore7.xpr!"
puts "  Tip: Drag any wave tab title out to float it in a separate window."
puts "======================================================================"
