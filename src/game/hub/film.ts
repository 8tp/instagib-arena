// The film on the Plaza's big screen, and the still of it. Ours: bot matches, taped from outside.
// As addresses, not imports: the build bakes the maps' light outside of vite, where a film is no module.
export const FILM = {
  film: new URL('./film.webm', import.meta.url).href,
  still: new URL('./film.webp', import.meta.url).href,
};
