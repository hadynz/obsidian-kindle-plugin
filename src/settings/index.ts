import { App, PluginSettingTab, requireApiVersion, SettingDefinitionItem } from 'obsidian';

import type KindlePlugin from '~/.';
import type FileManager from '~/fileManager';

import { libraryPage } from './pages/library';
import { metadataPage } from './pages/metadata';
import { notesPage } from './pages/notes';
import { syncPage } from './pages/sync';
import { templatesPage } from './pages/templates';
import { Group, group, LegacyPages } from './navigation';
import { PreviewPanel } from './panel';
import { about, companion } from './ui';

export class SettingsTab extends PluginSettingTab {
  private version: string;
  private reviewBlockIds: () => void;
  private legacy?: LegacyPages;
  private preview: PreviewPanel;

  constructor(app: App, plugin: KindlePlugin, private fileManager: FileManager) {
    super(app, plugin);
    this.version = plugin.manifest.version;
    this.reviewBlockIds = () => plugin.reviewBlockIds();
    this.preview = new PreviewPanel(plugin);
  }

  hide(): void {
    this.legacy?.clear();
    this.legacy = undefined;
    this.preview.close();
  }

  getSettingDefinitions(): SettingDefinitionItem[] {
    return this.home();
  }

  display(): void {
    this.hide();
    this.legacy = new LegacyPages(this.containerEl, this.home());
    this.legacy.show();
  }

  private refreshVisibility(focus: string): void {
    if (this.legacy) this.legacy.show(focus);
    else if (requireApiVersion('1.13.0')) this.refreshDomState();
  }

  private home(): Group[] {
    const refresh = (focus: string) => this.refreshVisibility(focus);
    return [
      group(
        undefined,
        companion(),
        this.preview.row('Settings'),
        libraryPage(this.app, this.preview, refresh),
        syncPage(this.fileManager, this.preview, refresh),
        metadataPage(refresh, this.preview),
        notesPage(this.app, this.reviewBlockIds, this.preview, refresh),
        templatesPage(this.preview)
      ),
      about(this.version),
    ];
  }
}
