/*
 * tunnel-indicator@atareao.es
 *
 * Copyright (c) 2020 Lorenzo Carbonell Cerezo <a.k.a. atareao>
 *
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to
 * deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or
 * sell copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 *
 * The above copyright notice and this permission notice shall be included in
 * all copies or substantial portions of the Software.
 *
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
 * FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
 * IN THE SOFTWARE.
 */

import {Extension, gettext} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import St from 'gi://St';
import Clutter from 'gi://Clutter';

const _ = gettext;

// For compatibility with different GNOME versions for ByteArray handling
function bytesToString(bytes) {
    if (bytes instanceof Uint8Array) {
        return new TextDecoder().decode(bytes);
    }
    return bytes.toString();
}

// A simple asynchronous read loop
function readOutput(stream, lineBuffer) {
    stream.read_line_async(0, null, (stream, res) => {
        try {
            let line = stream.read_line_finish_utf8(res)[0];

            if (line !== null) {
                lineBuffer.push(line);
                readOutput(stream, lineBuffer);
            }
        } catch (e) {
            logError(e);
        }
    });
}

var TunnelIndicator = GObject.registerClass(
    class TunnelIndicator extends PanelMenu.Button{
        _init(extension){
            super._init(0.0, 'Tunnel Indicator', false);
            this._extension = extension;
            this._settings = extension.getSettings();
            this._isActive = null;

            let box = new St.BoxLayout();
            this.icon = new St.Icon({style_class: 'system-status-icon'});
            box.add_child(this.icon);
            this.add_child(box);

            /* Start Menu */
            this.TunnelSwitch = new PopupMenu.PopupSwitchMenuItem(
                _('Tunnels status'),
                {active: true});

            this.tunnels_section = new PopupMenu.PopupMenuSection();
            this.menu.addMenuItem(this.tunnels_section);
            this.tunnels_section.addMenuItem(this.TunnelSwitch);
            
            /* Separator */
            this.menu.addMenuItem(new PopupMenu.PopupSeparatorMenuItem());
            
            /* Settings */
            this.settingsMenuItem = new PopupMenu.PopupMenuItem(_("Settings"));
            this.settingsMenuItem.connect('activate', () => {
                this._extension.openPreferences();
            });
            this.menu.addMenuItem(this.settingsMenuItem);
            
            /* Init */
            this._sourceId = 0;
            this._settingsChanged();
            this._settings.connect('changed', this._settingsChanged.bind(this));
        }

        _loadConfiguration(){
            this._tunnels = this._getValue('tunnels');
            this._checktime = this._getValue('checktime');
            if(this._checktime < 5){
                this._checktime = 5;
            }else if (this._checktime > 600){
                this._checktime = 600;
            }
            this._darktheme = this._getValue('darktheme');
            this._tunnelsSwitches = [];
            
            // Clear existing menu items
            if(this.tunnels_section.numMenuItems > 0){
                this.tunnels_section.removeAll();
            }
            
            this._tunnels.forEach((item, index, array) => {
                let [name, tunnel] = item.split('|');
                let tunnelSwitch = new PopupMenu.PopupSwitchMenuItem(
                    name,
                    {active: false});
                tunnelSwitch.label.set_name(tunnel);
                tunnelSwitch.connect('toggled', this._toggleSwitch.bind(this)); 
                this._tunnelsSwitches.push(tunnelSwitch);
                this.tunnels_section.addMenuItem(tunnelSwitch);
            });
        }

        _checkStatus(){
            let isActive = false;
            this._tunnelsSwitches.forEach((tunnelSwitch) => {
                if(tunnelSwitch.state){
                    isActive = true;
                }
            });
            if(this._isActive == null || this._isActive != isActive){
                this._isActive = isActive;
                this._set_icon_indicator(this._isActive);
            }
        }

        _executeCommandAsync(command){
            try {
                let [, pid, stdin, stdout, stderr] = GLib.spawn_async_with_pipes(
                    null, // Working directory
                    command, // Command array
                    null, // Process ENV
                    GLib.SpawnFlags.SEARCH_PATH | GLib.SpawnFlags.DO_NOT_REAP_CHILD,
                    null // Child setup function
                );

                GLib.close(stdin);

                let stdoutStream = new Gio.DataInputStream({
                    base_stream: new Gio.UnixInputStream({
                        fd: stdout,
                        close_fd: true
                    }),
                    close_base_stream: true
                });

                let stdoutLines = [];
                readOutput(stdoutStream, stdoutLines);

                let stderrStream = new Gio.DataInputStream({
                    base_stream: new Gio.UnixInputStream({
                        fd: stderr,
                        close_fd: true
                    }),
                    close_base_stream: true
                });

                let stderrLines = [];
                readOutput(stderrStream, stderrLines);

                GLib.child_watch_add(GLib.PRIORITY_DEFAULT_IDLE, pid, (pid, status) => {
                    if (status === 0) {
                        log(stdoutLines.join('\n'));
                    } else {
                        logError(new Error(stderrLines.join('\n')));
                    }
                    stdoutStream.close(null);
                    GLib.spawn_close_pid(pid);
                    this._update();
                });
            } catch (e) {
                logError(e);
            }
        }

        _toggleSwitch(widget, value){
            let command = widget.label.get_name();
            let command_check = 'pgrep -f "ssh ' + command +'"';
            let [res, out, err, status] = GLib.spawn_command_line_sync(command_check);
            if((status == 0) !== value){
                let acommand = null;
                if(value){
                    acommand = ['ssh'].concat(command.split(' '));
                }else{
                    let pid = bytesToString(out).split('\n')[0];
                    acommand = ['kill', pid];
                }
                this._executeCommandAsync(acommand);
            }
        }
        
        _getValue(keyName){
            return this._settings.get_value(keyName).deep_unpack();
        }

        _update(){
            this._tunnelsSwitches.forEach((tunnelSwitch, index, array) => {
                try{
                    const tunnel = tunnelSwitch.label.name;
                    const command = `pgrep -f "ssh ${tunnel}"`;
                    const [, , , ison] = GLib.spawn_command_line_sync(command);
                    GObject.signal_handlers_block_by_func(
                        tunnelSwitch, this._toggleSwitch);
                    tunnelSwitch.setToggleState(ison == 0);
                    GObject.signal_handlers_unblock_by_func(
                        tunnelSwitch, this._toggleSwitch);
                    this._checkStatus();
                } catch (e) {
                    logError(e);
                }
            });
            return true;
        }

        _set_icon_indicator(active){
            let darktheme = this._getValue('darktheme');
            let theme_string = (darktheme ? 'dark' : 'light');
            let status_string = (active ? 'active' : 'paused');
            let icon_string = 'tunnel-' + status_string + '-' + theme_string;
            this.icon.set_gicon(this._get_icon(icon_string));
        }

        _get_icon(icon_name){
            let base_icon = this._extension.dir.get_path() + '/icons/' + icon_name;
            let file_icon = Gio.File.new_for_path(base_icon + '.png');
            if(file_icon.query_exists(null) == false){
                file_icon = Gio.File.new_for_path(base_icon + '.svg');
            }
            if(file_icon.query_exists(null) == false){
                return null;
            }
            let icon = Gio.icon_new_for_string(file_icon.get_path());
            return icon;
        }

        _settingsChanged(){
            this._loadConfiguration();
            this._update();
            if(this._sourceId > 0){
                GLib.source_remove(this._sourceId);
            }
            this._sourceId = GLib.timeout_add_seconds(
                GLib.PRIORITY_DEFAULT, this._checktime,
                this._update.bind(this));
        }

        disableUpdate(){
            if(this._sourceId > 0){
                GLib.source_remove(this._sourceId);
            }
        }
    }
);

export default class TunnelIndicatorExtension extends Extension {
    constructor(metadata) {
        super(metadata);
        this._indicator = null;
    }

    enable() {
        this._indicator = new TunnelIndicator(this);
        Main.panel.addToStatusArea(this.uuid, this._indicator);
    }

    disable() {
        if (this._indicator) {
            this._indicator.disableUpdate();
            this._indicator.destroy();
            this._indicator = null;
        }
    }
}
