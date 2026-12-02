import List from './pages/List.js';
import Leaderboard from './pages/Leaderboard.js';
import Packs from './pages/Packs.js';
import Changelog from "./pages/Changelog.js";

export default [
    { path: '/', component: List },
    { path: '/leaderboard', component: Leaderboard },
    { path: '/packs', component: Packs },
    // Keep the old roulette URL working so existing bookmarks / links aren't broken
    { path: '/roulette', redirect: '/packs' },
    { path: "/changelog", component: Changelog },
];
