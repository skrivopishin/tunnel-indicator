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

import {ExtensionPreferences, gettext} from 'resource:///org/gnome/Shell/Extensions/js/extensions/prefs.js';

import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Gio from 'gi://Gio';
import Gtk from 'gi://Gtk';
import Adw from 'gi://Adw';

const _ = gettext;

export default class TunnelIndicatorPreferences extends ExtensionPreferences {
    fillPreferencesWindow(window) {
        window._settings = this.getSettings();
        
        const page = new Adw.PreferencesPage();
        const group = new Adw.PreferencesGroup({
            title: _('Tunnel Configuration'),
            description: _('Configure your SSH tunnels')
        });
        
        // Check time setting
        const checkTimeRow = new Adw.SpinRow({
            title: _('Check Time (seconds)'),
            subtitle: _('How often to check tunnel status'),
            adjustment: new Gtk.Adjustment({
                lower: 5,
                upper: 600,
                step_increment: 1,
                value: window._settings.get_int('checktime')
            })
        });
        
        window._settings.bind('checktime', checkTimeRow, 'value', Gio.SettingsBindFlags.DEFAULT);
        
        // Dark theme setting
        const darkThemeRow = new Adw.SwitchRow({
            title: _('Dark Theme'),
            subtitle: _('Use dark theme icons')
        });
        
        window._settings.bind('darktheme', darkThemeRow, 'active', Gio.SettingsBindFlags.DEFAULT);
        
        // Tunnels configuration info
        const tunnelsInfoRow = new Adw.ActionRow({
            title: _('Tunnels Configuration'),
            subtitle: _('Configure tunnels in the format: "name|ssh command"')
        });
        
        // Note about manual configuration
        const noteRow = new Adw.ActionRow({
            title: _('Manual Configuration'),
            subtitle: _('Edit the tunnels array in dconf-editor or using gsettings for now')
        });
        
        group.add(checkTimeRow);
        group.add(darkThemeRow);
        group.add(tunnelsInfoRow);
        group.add(noteRow);
        
        page.add(group);
        window.add(page);
    }
}
