import { store } from '../main.js';
import { fetchLeaderboard, groupByCountry } from '../content.js';
import ModeSwitch from '../components/Leaderboard/ModeSwitch.js';
import {
    localize,
    countryName,
    formatDate,
    getYoutubeIdFromUrl,
    getThumbnailFromId,
    parseDate,
} from '../util.js';

import Spinner from '../components/Spinner.js';
import Avatar from '../components/Leaderboard/Avatar.js';
import Flag from '../components/Flag.js';
import SearchSort from '../components/Leaderboard/SearchSort.js';

const playerSortOptions = [
    { value: 'points', label: 'Points', defaultDir: 'desc' },
    { value: 'levels', label: 'Levels Count', defaultDir: 'desc' },
    { value: 'hardest', label: 'Hardest Level', defaultDir: 'desc' },
];

const countrySortOptions = [
    ...playerSortOptions,
    { value: 'players', label: 'Players', defaultDir: 'desc' },
];

const creatorSortOption = {
    value: 'creator',
    label: 'Creator Points',
    defaultDir: 'desc',
};

const levelSortOptions = [
    { value: 'rank', label: 'Rank', defaultDir: 'asc' },
    { value: 'date', label: 'Date', defaultDir: 'desc' },
    { value: 'name', label: 'A-Z', defaultDir: 'asc' },
];

function filterAndSortLevels(levels, query, key, dir) {
    const q = query.trim().toLowerCase();
    const sign = dir === 'asc' ? 1 : -1;

    return levels
        .filter((l) => l.level.toLowerCase().includes(q))
        .sort((a, b) => {
            let result = 0;
            if (key === 'rank') {
                result = (a.rank - b.rank) * sign;
            } else if (key === 'name') {
                result =
                    a.level.localeCompare(b.level, undefined, {
                        sensitivity: 'base',
                        numeric: true,
                    }) * sign;
            } else if (key === 'date') {
                if (!a.date && b.date) return 1;
                if (a.date && !b.date) return -1;
                const dateA = parseDate(a.date);
                const dateB = parseDate(b.date);

                result = (dateA ?? -Infinity) - (dateB ?? -Infinity);
                result *= sign;
            }
            return result || a.rank - b.rank;
        });
}

function filterAndSortBoard(items, query, key, dir, matches) {
    const q = query.trim().toLowerCase();
    const sign = dir === 'asc' ? 1 : -1;

    const value = (p) => {
        if (key === 'levels') return p.beaten;
        if (key === 'players') return p.playerCount;
        if (key === 'hardest') return p.hardest ? -p.hardest.rank : null;
        if (key === 'creator') return p.creatorPoints;
        return p.total;
    };

    return items
        .filter((p) => matches(p, q))
        .sort((a, b) => {
            const va = value(a);
            const vb = value(b);
            if (va === null && vb !== null) return 1;
            if (va !== null && vb === null) return -1;
            return (va - vb) * sign || a.rank - b.rank;
        });
}

export default {
    components: {
        Spinner,
        Avatar,
        Flag,
        SearchSort,
        ModeSwitch,
    },
    data: () => ({
        leaderboard: [],
        countries: [],
        view: 'players',
        countryTab: 'players',
        activeTooltipIndex: null,
        loading: true,
        mode: 'beaten',
        selectedUser: null,
        selectedCountry: null,
        err: [],
        search: '',
        sortKey: 'points',
        sortDir: 'desc',
        playerSortOptions,
        countrySortOptions,
        levelSearch: '',
        levelSortKey: 'rank',
        levelSortDir: 'asc',
        levelSortOptions,
        store,
        collapsedSections: {
            completed: false,
            created: false,
        },
        thumbnailCache: {},
        mobileView: 'list',
    }),
    template: `
        <main v-if="loading" :class="{ dark: store.dark }">
            <Spinner></Spinner>
        </main>
        <main v-else class="page-leaderboard-container" :class="{ dark: store.dark, 'mobile-profile-open': mobileView === 'profile' }">
            <div class="page-leaderboard">
                <div class="error-container" v-if="err.length > 0">
                    <p class="error">
                        Leaderboard may be incorrect, as the following levels could not be loaded: {{ err.join(', ') }}
                    </p>
                </div>
                <div class="board-container">
                <ModeSwitch :mode="mode" @change="setMode" />
                    <div class="tabs board-tabs" role="tablist">
                        <button type="button" role="tab" class="tab" :class="{ selected: view === 'players' }" :aria-selected="view === 'players'" @click="setView('players')">Players</button>
                        <button type="button" role="tab" class="tab" :class="{ selected: view === 'countries' }" :aria-selected="view === 'countries'" @click="setView('countries')">Countries</button>
                    </div>
                    <SearchSort
                        class="board-controls"
                        v-model:search="search"
                        v-model:sortKey="sortKey"
                        v-model:sortDir="sortDir"
                        :options="boardSortOptions"
                        :placeholder="view === 'players' ? 'Search players' : 'Search countries'"
                    />
                    <div class="board-list" v-if="view === 'players'">
                        <table class="board">
                            <tr v-for="player in players" :key="player.user">
                                <td class="rank">
                                    <p class="type-label-lg">#{{ player.rank }}</p>
                                </td>
                                <td class="total">
                                    <p class="type-label-lg">{{ localize(player.total) }}</p>
                                </td>
                                <td class="country">
                                    <p class="type-label-lg"><router-link v-if="player.country" class="flag-link" :title="countryName(player.country)" :to="{ path: '/leaderboard', query: routeQuery({ view: 'countries', country: player.country }) }">
    <Flag class="flag--title" :code="player.country" />
</router-link></p>
                                </td>
                                <td class="user" :class="{ 'active': selectedUser === player.user }">
                                    <button @click="selectPlayer(player.user, true)">
                                        <span class="type-label-lg">{{ player.user }}</span>
                                        <span v-if="detail(player)" class="detail type-label-md">{{ detail(player) }}</span>
                                    </button>
                                </td>
                            </tr>
                        </table>
                        <p class="empty" v-if="players.length === 0">No players found.</p>
                    </div>
                    <div class="board-list" v-else>
                        <table class="board">
                            <tr v-for="country in countryBoard" :key="country.code">
                                <td class="rank">
                                    <p class="type-label-lg">#{{ country.rank }}</p>
                                </td>
                                <td class="total">
                                    <p class="type-label-lg">{{ localize(country.total) }}</p>
                                </td>
                                <td class="country">
                                    <p class="type-label-lg"><Flag class="flag--title" :code="country.code" /></p>
                                </td>
                                <td class="user" :class="{ 'active': selectedCountry === country.code }">
                                    <button @click="selectCountry(country.code, true)">
                                        <span class="type-label-lg"> {{ country.name }}</span>
                                        <span v-if="countryDetail(country)" class="detail type-label-md">{{ countryDetail(country) }}</span>
                                    </button>
                                </td>
                            </tr>
                        </table>
                        <p class="empty" v-if="countries.length === 0">No countries yet. Add a country code for a player in data/players.json.</p>
                        <p class="empty" v-else-if="countryBoard.length === 0">No countries found.</p>
                    </div>
                </div>
                <div class="player-container" ref="playerContainer">
                    <ModeSwitch
    class="mobile-mode-switch"
    :mode="mode"
    @change="setMode"
/>

<button
    type="button"
    class="mobile-back-btn type-label-md"
    @click="mobileView = 'list'"
>
    <svg viewBox="0 0 24 24" aria-hidden="true">
        <path
            d="M15 6l-6 6 6 6"
            fill="none"
            stroke="currentColor"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
        />
    </svg>
    <span>Back to Leaderboard</span>
</button>
                    <div class="player" v-if="view === 'countries' && countryEntry">
                        <div class="profile-header-card">
                            <div class="profile-identity">
                                <div class="profile-flag">
                                    <Flag :code="countryEntry.code" />
                                </div>
                                <div class="profile-title-box">
                                    <div class="profile-user-row">
                                        <h1>{{ countryEntry.name }}</h1>
                                    </div>
                                    <span class="profile-rank-badge">Rank: #{{ countryEntry.rank }}</span>
                                </div>
                            </div>
                            <div class="profile-stat-strip">
                                <div class="stat-box">
                                    <span class="stat-box-label">Points</span>
                                    <span class="stat-box-val">{{ localize(countryEntry.total) }}</span>
                                </div>
                                <div class="stat-box" v-if="mode === 'created'">
                                    <span class="stat-box-label">Creator Points</span>
                                    <span class="stat-box-val">{{ localize(countryEntry.creatorPoints) }}</span>
                                </div>
                                <div class="stat-box">
                                    <span class="stat-box-label">Players</span>
                                    <span class="stat-box-val">{{ countryEntry.playerCount }}</span>
                                </div>
                                <div class="stat-box">
                                    <span class="stat-box-label">Demons</span>
                                    <span class="stat-box-val">{{ countryEntry.beaten }}</span>
                                </div>
                                <div class="stat-box">
                                    <span class="stat-box-label">Hardest</span>
                                    <span class="stat-box-val">
                                        <router-link v-if="countryEntry.hardest" :to="levelLink(countryEntry.hardest.path)">{{ countryEntry.hardest.level }}</router-link>
                                        <template v-else>-</template>
                                    </span>
                                </div>
                            </div>
                        </div>

                        <div class="tabs country-profile-tabs" role="tablist">
                            <button
                                type="button"
                                role="tab"
                                class="tab"
                                :class="{ selected: countryTab === 'players' }"
                                :aria-selected="countryTab === 'players'"
                                @click="countryTab = 'players'"
                            >
                                Players
                            </button>
                            <button
                                type="button"
                                role="tab"
                                class="tab"
                                :class="{ selected: countryTab === 'completed' }"
                                :aria-selected="countryTab === 'completed'"
                                @click="countryTab = 'completed'"
                            >
                                Completed
                            </button>
                            <button v-if="mode === 'created'"
                                type="button"
                                role="tab"
                                class="tab"
                                :class="{ selected: countryTab === 'created' }"
                                :aria-selected="countryTab === 'created'"
                                @click="countryTab = 'created'"
                            >
                                Created
                            </button>
                        </div>

                        <!-- Players Tab -->
                        <section v-if="countryTab === 'players'">
                            <h3>Players ({{ countryEntry.playerCount }})</h3>
                            <div class="member-list">
                                <router-link
    v-for="(member, i) in countryEntry.players"
    :key="member.user"
    class="member-row"
    :to="{ path: '/leaderboard', query: routeQuery({ player: member.user }) }"
>
                                    <span class="member-rank type-label-lg">#{{ i + 1 }}</span>
                                    <span><Avatar class="member-pfp" :name="member.user" :pfp="member.pfp" /></span>
                                    <span class="member-name type-label-lg">{{ member.user }}</span>
                                    <span class="member-meta-group">
                                        <span class="member-count type-label-md">{{ member.beaten }} {{ member.beaten === 1 ? 'level' : 'levels' }}</span>
                                        <span v-if="member.hardest" class="member-hardest type-label-md">{{ member.hardest.level }}</span>
                                    </span>
                                    <span class="member-score type-label-lg">{{ localize(member.total) }}</span>
                                </router-link>
                            </div>
                        </section>

                        <!-- Completed Tab -->
                        <section v-else-if="countryTab === 'completed'">
                            <h3>Completed ({{ countryEntry.completions.length }})</h3>
                            <table class="table" v-if="countryEntry.completions.length > 0">
                                <!-- Completed Tab -->
<tr
    v-for="item in countryEntry.completions"
    :key="'cc-' + item.path"
    class="level-card"
    :style="{ '--level-thumbnail': thumbnail(item.verificationLink) }"
>
                                    <td class="rank">
                                        <p>#{{ item.rank }}</p>
                                    </td>
                                    <td class="level">
                                        <router-link class="type-label-lg" :to="levelLink(item.path)">{{ item.level }}</router-link>
                                    </td>
                                    <td class="country-comp-meta">
                                        <template v-if="item.statusLabel">
                                            <span class="country-comp-sublabel">{{ item.statusLabel }}</span>
                                            <span class="country-comp-holder">{{ item.user }}</span>
                                        </template>
                                    </td>
                                    <td class="watch">
                                        <a
                                            v-if="item.link"
                                            class="watch-link"
                                            :href="item.link"
                                            target="_blank"
                                            rel="noopener"
                                            :title="item.isVerified ? 'Watch verification' : 'Watch record'"
                                            :aria-label="item.isVerified ? 'Watch verification' : 'Watch record'"
                                        >
                                            <svg v-if="isYouTube(item.link)" viewBox="0 0 24 24" aria-hidden="true">
                                                <rect x="1" y="4.5" width="22" height="15" rx="4.2" fill="#FF0033"/>
                                                <path d="M10 8.8v6.4l5.6-3.2z" fill="#fff"/>
                                            </svg>
                                            <svg v-else viewBox="0 0 24 24" aria-hidden="true">
                                                <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/>
                                                <path d="M10 8.5v7l6-3.5z" fill="currentColor"/>
                                            </svg>
                                        </a>
                                    </td>
                                </tr>
                            </table>
                            <p class="empty" v-else>No completed levels for this country yet.</p>
                        </section>

                        <!-- Created Tab -->
                        <section v-else-if="countryTab === 'created'">
                            <h3>Created ({{ countryEntry.createdLevels.length }})</h3>
                            <table class="table" v-if="countryEntry.createdLevels.length > 0">
                                <!-- Created Tab -->
<tr
    v-for="(item, idx) in countryEntry.createdLevels"
    :key="'cr-' + item.path + '-' + idx"
    class="level-card"
    :style="{ '--level-thumbnail': thumbnail(item.verificationLink) }"
>
                                    <td class="rank">
                                        <p>#{{ item.rank }}</p>
                                    </td>
                                    <td class="level">
                                        <router-link class="type-label-lg" :to="{ path: '/', query: { level: item.path } }">{{ item.level }}</router-link>
                                    </td>
                                    <td class="country-created-meta">
                                        <span class="country-comp-sublabel">{{ item.roleLabel }}</span>
                                        <span
                                            v-if="item.hasMultipleCreators"
                                            class="country-multi-trigger"
                                            tabindex="0"
                                            @mouseenter="activeTooltipIndex = idx"
                                            @mouseleave="clearCreatorTooltip(idx)"
                                            @focus="activeTooltipIndex = idx"
                                            @blur="clearCreatorTooltip(idx)"
                                            @click.prevent="toggleCreatorTooltip(idx)"
                                        >
                                            <span class="country-comp-holder">{{ item.displayValue }}</span>
                                            <span class="country-info-icon" aria-hidden="true">i</span>
                                            <span
                                                class="country-creators-tooltip"
                                                :class="{ visible: activeTooltipIndex === idx }"
                                                role="tooltip"
                                            >
                                                <span class="country-tooltip-heading">{{ item.roleLabel }}</span>
                                                <span class="country-tooltip-names">{{ item.countryCreators.join(', ') }}</span>
                                            </span>
                                        </span>
                                        <span v-else class="country-comp-holder">{{ item.displayValue }}</span>
                                    </td>
                                    <td class="watch">
                                        <a
                                            v-if="item.link"
                                            class="watch-link"
                                            :href="item.link"
                                            target="_blank"
                                            rel="noopener"
                                            title="Watch showcase / verification"
                                            aria-label="Watch showcase / verification"
                                        >
                                            <svg v-if="isYouTube(item.link)" viewBox="0 0 24 24" aria-hidden="true">
                                                <rect x="1" y="4.5" width="22" height="15" rx="4.2" fill="#FF0033"/>
                                                <path d="M10 8.8v6.4l5.6-3.2z" fill="#fff"/>
                                            </svg>
                                            <svg v-else viewBox="0 0 24 24" aria-hidden="true">
                                                <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/>
                                                <path d="M10 8.5v7l6-3.5z" fill="currentColor"/>
                                            </svg>
                                        </a>
                                    </td>
                                </tr>
                            </table>
                            <p class="empty" v-else>No levels created by players from this country yet.</p>
                        </section>
                    </div>
                    <div class="player" v-else-if="view === 'players' && entry">
                        <div class="profile-header-card">
                            <div class="profile-identity">
                                <Avatar :name="entry.user" :pfp="entry.pfp" />
                                <div class="profile-title-box">
                                    <div class="profile-user-row">
                                        <router-link v-if="entry.country" class="flag-link" :title="countryName(entry.country)" :to="{ path: '/leaderboard', query: routeQuery({ view: 'countries', country: entry.country }) }">
    <Flag class="flag--title" :code="entry.country" />
</router-link>
                                        <h1>{{ entry.user }}</h1>
                                    </div>
                                    <span class="profile-rank-badge">Rank: #{{ entry.rank }}</span>
                                </div>
                            </div>
                            <div class="profile-stat-strip">
                                <div class="stat-box">
                                    <span class="stat-box-label">Points</span>
                                    <span class="stat-box-val">{{ localize(entry.total) }}</span>
                                </div>
                                <div class="stat-box" v-if="mode === 'created'">
                                    <span class="stat-box-label">Creator Points</span>
                                    <span class="stat-box-val">{{ localize(entry.creatorPoints) }}</span>
                                </div>
                                <div class="stat-box">
                                    <span class="stat-box-label">Levels</span>
                                    <span class="stat-box-val">{{ entry.beaten }}</span>
                                </div>
                                <div class="stat-box">
                                    <span class="stat-box-label">Hardest</span>
                                    <span class="stat-box-val">
                                        <router-link v-if="entry.hardest" :to="levelLink(entry.hardest.path)">{{ entry.hardest.level }}</router-link>
                                        <template v-else>-</template>
                                    </span>
                                </div>
                            </div>
                        </div>

                        <!-- Compact Packs Sections Placed Above the Search Bar -->
                        <div v-if="(entry.completedPacks && entry.completedPacks.length > 0) || (entry.inProgressPacks && entry.inProgressPacks.length > 0)" class="profile-packs-wrapper">
                            <!-- Completed Packs -->
                            <div v-if="entry.completedPacks && entry.completedPacks.length > 0" class="profile-packs-category">
                            <div class="profile-packs-category-title">Completed packs ({{ entry.completedPacks.length }})</div>
                                <div class="profile-packs-compact-grid">
                                    <router-link
    v-for="pack in entry.completedPacks"
    :key="'cp-' + pack.id"
    class="profile-pack-card-compact"
    :to="{ path: '/packs', query: { pack: pack.id } }"
>
    <div class="profile-pack-card-thumb" :style="getThumbnailStyle(pack.thumbnail)"></div>
    <div class="profile-pack-card-info">
        <p class="profile-pack-name">{{ pack.name }}</p>
        <div class="profile-pack-card-bottom">
            <span class="profile-pack-pts">+{{ localize(pack.bonusPoints) }} pts</span>
            <span class="profile-pack-status"><svg viewBox="0 0 24 24" aria-hidden="true" width="14" height="14">
    <path d="M5 13l4 4L19 7" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>
</svg></span>
        </div>
    </div>
</router-link>
                                </div>
                            </div>

                            <!-- In Progress Packs -->
                            <div v-if="entry.inProgressPacks && entry.inProgressPacks.length > 0" class="profile-packs-category">
                            <div class="profile-packs-category-title">In progress ({{ entry.inProgressPacks.length }})</div>
                                <div class="profile-packs-compact-grid">
                                    <router-link
    v-for="pack in entry.inProgressPacks"
    :key="'ip-' + pack.id"
    class="profile-pack-card-compact"
    :to="{ path: '/packs', query: { pack: pack.id } }"
>
    <div class="profile-pack-card-thumb" :style="getThumbnailStyle(pack.thumbnail)"></div>
    <div class="profile-pack-card-info">
        <p class="profile-pack-name">{{ pack.name }}</p>
        <div class="profile-pack-card-bottom">
            <span class="profile-pack-status"><svg viewBox="0 0 24 24" aria-hidden="true" width="14" height="14">
    <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="2.5"/>
    <path d="M12 7v5l3 3" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/>
</svg></span>
        </div>
    </div>
</router-link>
                                </div>
                            </div>
                        </div>

                        <SearchSort
                            v-if="entry.beaten > 0"
                            v-model:search="levelSearch"
                            v-model:sortKey="levelSortKey"
                            v-model:sortDir="levelSortDir"
                            :options="levelSortOptions"
                            placeholder="Search levels beaten"
                        />

                        <section v-if="combinedLevels.length > 0" class="collapsible-section">
                            <h2 class="collapsible-header" @click="toggleSection('completed')">
                                <span>Completed ({{ countLabel(combinedLevels.length, (entry.completed.length + entry.verified.length)) }})</span>
                                <svg class="collapse-icon" :class="{ rotated: collapsedSections.completed }" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
                            </h2>
                            <div v-show="!collapsedSections.completed">
                                <table class="table" v-if="combinedLevels.length > 0">
                                    <tr
                                        v-for="level in combinedLevels"
                                        :key="(level.isVerified ? 'v-' : 'c-') + level.rank"
                                        class="level-card"
                                        :style="{ '--level-thumbnail': thumbnail(level.link) }"
                                    >
                                        <td class="rank">
                                            <p>#{{ level.rank }}</p>
                                        </td>
                                        <td class="level">
                                            <router-link class="type-label-lg" :to="levelLink(level.path)">{{ level.level }}</router-link>
                                        </td>
                                        <td class="date">
                                            <p v-if="level.isVerified">
                                                <span class="verified-tag">Verified</span>
                                            </p>
                                            <p v-else>{{ formatDate(level.date) }}</p>
                                        </td>
                                        <td class="score">
                                            <p>+{{ localize(level.score) }}</p>
                                        </td>
                                        <td class="watch">
                                            <a
                                                v-if="level.link"
                                                class="watch-link"
                                                :href="level.link"
                                                target="_blank"
                                                rel="noopener"
                                                :title="level.isVerified ? 'Watch verification' : 'Watch record'"
                                                :aria-label="level.isVerified ? 'Watch verification' : 'Watch record'"
                                            >
                                                <svg v-if="isYouTube(level.link)" viewBox="0 0 24 24" aria-hidden="true">
                                                    <rect x="1" y="4.5" width="22" height="15" rx="4.2" fill="#FF0033"/>
                                                    <path d="M10 8.8v6.4l5.6-3.2z" fill="#fff"/>
                                                </svg>
                                                <svg v-else viewBox="0 0 24 24" aria-hidden="true">
                                                    <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" stroke-width="2"/>
                                                    <path d="M10 8.5v7l6-3.5z" fill="currentColor"/>
                                                </svg>
                                            </a>
                                        </td>
                                    </tr>
                                </table>
                                <p class="empty" v-else>No levels match your search.</p>
                            </div>
                        </section>

                        <section v-if="entry.created.length > 0" class="collapsible-section">
                            <h2 class="collapsible-header" @click="toggleSection('created')">
                                <span>Created &amp; Published ({{ entry.created.length }})</span>
                                <svg class="collapse-icon" :class="{ rotated: collapsedSections.created }" viewBox="0 0 24 24"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
                            </h2>
                            <div v-show="!collapsedSections.created">
                                <table class="table">
                                    <tr
                                        v-for="level in created"
                                        :key="'m-' + level.rank"
                                        class="level-card"
                                        :style="{ '--level-thumbnail': thumbnail(level.link) }"
                                    >
                                        <td class="rank">
                                            <p>#{{ level.rank }}</p>
                                        </td>
                                        <td class="level">
                                        <router-link class="type-label-lg" :to="{ path: '/', query: { level: level.path } }">{{ level.level }}</router-link>
                                        </td>
                                        <td class="role">
    <p>{{ level.role }}</p>
</td>

<td class="score creator-score">
    <p>
    {{ level.points }}
        <img class="creator-points-icon" src="/assets/creator_points.svg" alt="" />
    </p>
</td>
                                    </tr>
                                </table>
                            </div>
                        </section>

                    </div>
                    <p class="empty" v-else-if="view === 'countries'">Select a country to see its players.</p>
                    <p class="empty" v-else>Nobody is on the leaderboard yet.</p>
                </div>
            </div>
        </main>
    `,
    computed: {
        entry() {
            return (
                this.leaderboard.find((e) => e.user === this.selectedUser) ??
                null
            );
        },
        countryEntry() {
            return (
                this.countries.find((c) => c.code === this.selectedCountry) ??
                null
            );
        },
        players() {
            return filterAndSortBoard(
                this.leaderboard,
                this.search,
                this.sortKey,
                this.sortDir,
                (p, q) => p.user.toLowerCase().includes(q),
            );
        },
        countryBoard() {
            return filterAndSortBoard(
                this.countries,
                this.search,
                this.sortKey,
                this.sortDir,
                (c, q) =>
                    c.name.toLowerCase().includes(q) ||
                    c.code.toLowerCase() === q,
            );
        },
        combinedLevels() {
            const verified = (this.entry?.verified ?? []).map((l) => ({
                ...l,
                isVerified: true,
            }));
            const completed = (this.entry?.completed ?? []).map((l) => ({
                ...l,
                isVerified: false,
            }));
            return filterAndSortLevels(
                [...verified, ...completed],
                this.levelSearch,
                this.levelSortKey,
                this.levelSortDir,
            );
        },
        created() {
            return [...(this.entry?.created ?? [])].sort(
                (a, b) => a.rank - b.rank,
            );
        },
        boardSortOptions() {
            const base = this.view === 'players' ? playerSortOptions : countrySortOptions;
            return this.mode === 'created' ? [...base, creatorSortOption] : base;
        },
    },
    watch: {
        async '$route.fullPath'() {
            if (this.loading || this.$route.path !== '/leaderboard') {
                return;
            }
            const mode = this.$route.query.mode === 'created' ? 'created' : 'beaten';
            if (mode !== this.mode) {
                this.mode = mode;
                this.sortKey = 'points';
                this.sortDir = 'desc';
                this.countryTab = 'players';
                this.levelSearch = '';
                await this.loadBoard();
            }
            this.syncFromRoute();
        },
        selectedUser() {
            this.levelSearch = '';
            this.resetProfileScroll();
        },
        selectedCountry() {
            this.countryTab = 'players';
            this.activeTooltipIndex = null;
            this.resetProfileScroll();
        },
        countryTab() {
            this.activeTooltipIndex = null;
        },
    },
    async mounted() {
        this.mode = this.$route.query.mode === 'created' ? 'created' : 'beaten';
        await this.loadBoard();
        this.syncFromRoute();
        this.loading = false;
        const query = this.$route.query;
        if (query.player || query.country) {
            this.$nextTick(() =>
                this.$el
                    ?.querySelector?.('.board-list .user.active')
                    ?.scrollIntoView({ block: 'center' }),
            );
        }
    },
    methods: {
        localize,
        clearCreatorTooltip(idx) {
            if (this.activeTooltipIndex === idx) {
                this.activeTooltipIndex = null;
            }
        },
        toggleCreatorTooltip(idx) {
            this.activeTooltipIndex = this.activeTooltipIndex === idx ? null : idx;
        },
        userFromQuery(value) {
            const wanted = (Array.isArray(value) ? value[0] : value) ?? '';
            return (
                this.leaderboard.find(
                    (e) => e.user.toLowerCase() === wanted.toLowerCase(),
                )?.user ??
                this.leaderboard[0]?.user ??
                null
            );
        },
        countryFromQuery(value) {
            const wanted = (Array.isArray(value) ? value[0] : value) ?? '';
            return (
                this.countries.find(
                    (c) => c.code === String(wanted).trim().toLowerCase(),
                )?.code ??
                this.countries[0]?.code ??
                null
            );
        },
                async loadBoard() {
            const [leaderboard, err] = await fetchLeaderboard(this.mode);
            this.leaderboard = leaderboard;
            this.countries = groupByCountry(leaderboard);
            this.err = err;
        },
        routeQuery(query) {
            return this.mode === 'created' ? { ...query, mode: 'created' } : query;
        },
        levelLink(path) {
            return {
                path: '/',
                query: this.mode === 'created' ? { level: path, tab: 'created' } : { level: path },
            };
        },
        async setMode(mode) {
            if (mode === this.mode) {
                return;
            }
            this.mode = mode;
            this.sortKey = 'points';
            this.sortDir = 'desc';
            this.search = '';
            this.levelSearch = '';
            this.countryTab = 'players';
            this.activeTooltipIndex = null;
            await this.loadBoard();
            // keep the same player/country if they exist in the new mode
            this.selectedUser =
                this.leaderboard.find((e) => e.user === this.selectedUser)?.user ??
                this.leaderboard[0]?.user ??
                null;
            this.selectedCountry =
                this.countries.find((c) => c.code === this.selectedCountry)?.code ??
                this.countries[0]?.code ??
                null;
            const query =
                this.view === 'countries'
                    ? this.selectedCountry
                        ? { view: 'countries', country: this.selectedCountry }
                        : { view: 'countries' }
                    : this.selectedUser
                      ? { player: this.selectedUser }
                      : {};
            this.$router.replace({ path: '/leaderboard', query: this.routeQuery(query) });
        },
        thumbnail(link) {
            const id = getYoutubeIdFromUrl(link || '');
            if (!id) return 'none';

            if (this.thumbnailCache[id]) {
                return `url("${this.thumbnailCache[id]}")`;
            }

            const maxresUrl = `https://img.youtube.com/vi/${id}/maxresdefault.jpg`;
            const hqUrl = `https://img.youtube.com/vi/${id}/hqdefault.jpg`;

            this.thumbnailCache[id] = maxresUrl;

            const img = new Image();
            img.onload = () => {
                if (img.naturalWidth <= 120 || img.naturalHeight <= 90) {
                    this.thumbnailCache[id] = hqUrl;
                    this.$forceUpdate?.();
                }
            };
            img.src = maxresUrl;

            return `url("${this.thumbnailCache[id]}")`;
        },
        getThumbnailStyle(thumbnail) {
            if (!thumbnail || typeof thumbnail !== 'string') return {};
            const val = thumbnail.trim();
            if (!val) return {};

            if (val.includes('-gradient(')) {
                return { backgroundImage: val };
            }

            if (
                val.startsWith('http://') ||
                val.startsWith('https://') ||
                val.startsWith('/') ||
                val.startsWith('./') ||
                /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i.test(val)
            ) {
                return { backgroundImage: `url("${val}")` };
            }

            return { backgroundColor: val };
        },
        syncFromRoute() {
            const query = this.$route.query;
            const view =
                query.view === 'countries' || query.country
                    ? 'countries'
                    : 'players';
            if (view !== this.view) {
                this.view = view;
                this.countryTab = 'players';
                this.activeTooltipIndex = null;
                this.search = '';
                this.sortKey = 'points';
                this.sortDir = 'desc';
            }
            if (view === 'countries') {
                this.selectedCountry = this.countryFromQuery(query.country);
            } else {
                this.selectedUser = this.userFromQuery(query.player);
            }
        },
        setView(view) {
            if (view === this.view) {
                return;
            }
            this.view = view;
            this.countryTab = 'players';
            this.activeTooltipIndex = null;
            this.search = '';
            this.sortKey = 'points';
            this.sortDir = 'desc';
            if (view === 'countries') {
                this.selectedCountry =
                    this.countryEntry?.code ?? this.countries[0]?.code ?? null;
                this.$router.replace({
                    path: '/leaderboard',
                    query: this.routeQuery(
                        this.selectedCountry
                            ? { view: 'countries', country: this.selectedCountry }
                            : { view: 'countries' },
                    ),
                });
            } else {
                this.$router.replace({
                    path: '/leaderboard',
                    query: this.routeQuery(
                        this.selectedUser ? { player: this.selectedUser } : {},
                    ),
                });
            }
        },
        selectPlayer(user, fromUserClick = false) {
            this.selectedUser = user;
            if (fromUserClick) {
                this.mobileView = 'profile';
            }
            this.$router.replace({
                path: '/leaderboard',
                query: this.routeQuery({ player: user }),
            });
        },
        selectCountry(code, fromUserClick = false) {
            this.selectedCountry = code;
            if (fromUserClick) {
                this.mobileView = 'profile';
            }
            this.$router.replace({
                path: '/leaderboard',
                query: this.routeQuery({ view: 'countries', country: code }),
            });
        },
        toggleSection(section) {
            this.collapsedSections[section] = !this.collapsedSections[section];
        },
        resetProfileScroll() {
            this.$nextTick(() => {
                if (this.$refs.playerContainer) {
                    this.$refs.playerContainer.scrollTop = 0;
                }
            });
        },
        countryName,
        formatDate,
        isYouTube(link) {
            return /(?:youtube\.com|youtu\.be)\//i.test(link || '');
        },
        detail(player) {
            if (this.sortKey === 'creator') {
                return `${player.creatorPoints} creator ${player.creatorPoints === 1 ? 'point' : 'points'}`;
            }
            if (this.sortKey === 'levels') {
                return `${player.beaten} ${player.beaten === 1 ? 'level' : 'levels'}`;
            }
            if (this.sortKey === 'hardest') {
                return player.hardest
                    ? `#${player.hardest.rank} ${player.hardest.level}`
                    : 'No levels beaten';
            }
            return '';
        },
        countryDetail(country) {
            if (this.sortKey === 'creator') {
                return `${country.creatorPoints} creator ${country.creatorPoints === 1 ? 'point' : 'points'}`;
            }
            if (this.sortKey === 'levels') {
                return `${country.beaten} ${country.beaten === 1 ? 'level' : 'levels'}`;
            }
            if (this.sortKey === 'players') {
                return `${country.playerCount} ${country.playerCount === 1 ? 'player' : 'players'}`;
            }
            if (this.sortKey === 'hardest') {
                return country.hardest
                    ? `#${country.hardest.rank} ${country.hardest.level} (${country.hardest.user})`
                    : 'No levels beaten';
            }
            return '';
        },
        countLabel(shown, total) {
            return shown === total ? `${total}` : `${shown} of ${total}`;
        },
    },
};