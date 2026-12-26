import { backendOrigin } from './backend';

// Outbound links used across the app (source, issue tracker, community). Kept in
// one place so they're easy to update in a fork.

export const GITHUB_URL = 'https://github.com/8tp/instagib-arena';

// Set this to your server invite once you have one. '' hides the Discord link.
export const DISCORD_URL = '';

// Drawn by the server (server/pages/legal.ts). A portal's copy of the game has no
// such pages, so there they lead to the website.
export const PRIVACY_URL = `${backendOrigin}/privacy`;
export const TERMS_URL = `${backendOrigin}/terms`;
