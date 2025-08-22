import { App, Notice, Plugin, PluginSettingTab, Setting } from 'obsidian';

const GITHUB_GRAPHQL = "https://api.github.com/graphql";

interface GitHubStarsSyncSettings {
	github_username: string,
	github_token: string;
}

const DEFAULT_SETTINGS: GitHubStarsSyncSettings = {
	github_username: '',
	github_token: ''
}

export default class GitHubStarsSync extends Plugin {
	settings: GitHubStarsSyncSettings;

	async onload() {
		await this.loadSettings();

		// This creates an icon in the left ribbon.
		const ribbonIconEl = this.addRibbonIcon('dice', 'GitHub Stars Sync Plugin', (_evt: MouseEvent) => {
			// Called when the user clicks the icon.
			new Notice('This is a notice!');
		});
		// Perform additional things with the ribbon
		ribbonIconEl.addClass('my-plugin-ribbon-class');

		// This adds a status bar item to the bottom of the app. Does not work on mobile apps.
		this.addCommand({
			id: "write-github-stars",
			name: "Write GitHub Stars to file",
			callback: async () => {
				const statusBarItemEl = this.addStatusBarItem();
				statusBarItemEl.setText('Fetching stars');
				try {
					const repos = await this.fetchStarredRepos(this.settings.github_username, this.settings.github_token);
					const content = repos.map((repo) => `[${repo}](https://github.com/${repo})`).join("\n");

					const fileName = "GitHub Stars.md"; // file will be in vault root
					let file = this.app.vault.getAbstractFileByPath(fileName);

					if (file) {
						// File exists → overwrite
						await this.app.vault.modify(file as any, content);
					} else {
						// File doesn’t exist → create
						await this.app.vault.create(fileName, content);
					}

					new Notice(`Wrote ${repos.length} repos to ${fileName}`);
				} catch (err) {
					console.error(err);
					new Notice("Failed to fetch or write GitHub stars");
				}
				statusBarItemEl.remove();
			},
		});


		// This adds a settings tab so the user can configure various aspects of the plugin
		this.addSettingTab(new GitHubStarsSyncSettingTab(this.app, this));

		// If the plugin hooks up any global DOM events (on parts of the app that doesn't belong to this plugin)
		// Using this function will automatically remove the event listener when this plugin is disabled.
		this.registerDomEvent(document, 'click', (evt: MouseEvent) => {
			console.log('click', evt);
		});

		// When registering intervals, this function will automatically clear the interval when the plugin is disabled.
		this.registerInterval(window.setInterval(() => console.log('setInterval'), 5 * 60 * 1000));
	}

	onunload() {

	}

	async loadSettings() {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings() {
		await this.saveData(this.settings);
	}

	async fetchStarredRepos(username: string, token: string): Promise<string[]> {
		let repos: string[] = [];
		let hasNextPage = true;
		let after: string | null = null;

		while (hasNextPage) {
			const query = `
				query($username: String!, $after: String) {
					user(login: $username) {
						starredRepositories(first: 100, after: $after) {
							pageInfo {
								hasNextPage
								endCursor
							}
							nodes {
								name
								owner {
									login
								}
							}
						}
					}
				}
			`;

			const res = await fetch(GITHUB_GRAPHQL, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					"Authorization": `Bearer ${token}`,
				},
				body: JSON.stringify({ query, variables: { username, after } }),
			});

			if (!res.ok) {
				throw new Error(`GitHub API error: ${res.status} ${res.statusText}`);
			}

			const json = await res.json();

			if (json.errors) {
				console.error("GraphQL errors:", json.errors);
				throw new Error("GraphQL query failed");
			}

			const starred = json.data.user.starredRepositories;
			for (const repo of starred.nodes) {
				repos.push(`${repo.owner.login}/${repo.name}`);
			}

			hasNextPage = starred.pageInfo.hasNextPage;
			after = starred.pageInfo.endCursor;
		}

		return repos;
	}
}

class GitHubStarsSyncSettingTab extends PluginSettingTab {
	plugin: GitHubStarsSync;

	constructor(app: App, plugin: GitHubStarsSync) {
		super(app, plugin);
		this.plugin = plugin;
	}

	display(): void {
		const {containerEl} = this;

		containerEl.empty();

		new Setting(containerEl)
			.setName('GitHub Username')
			.setDesc('Your GitHub username')
			.addText(text => text
				.setPlaceholder('Username')
				.setValue(this.plugin.settings.github_username)
				.onChange(async (value) => {
					this.plugin.settings.github_username = value;
					await this.plugin.saveSettings();
				}));

		new Setting(containerEl)
			.setName('GitHub Personal Access Token')
			.setDesc('It\'s best to use a fine-grained personal access token with only "Starring" user permissions (read) set')
			.addText(text => text
				.setPlaceholder('Token')
				.setValue(this.plugin.settings.github_token)
				.onChange(async (value) => {
					this.plugin.settings.github_token = value;
					await this.plugin.saveSettings();
				}).inputEl.setAttribute("type", "password"));
	}
}
