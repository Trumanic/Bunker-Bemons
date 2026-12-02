import { store } from "../main.js";
import { fetchList, fetchCreated } from "../content.js";
import Spinner from "../components/Spinner.js";

const PAGE_SIZE = 25;

export default {
    components: { Spinner },
    template: `
        <main v-if="loading" :class="{ dark: store.dark }">
            <Spinner></Spinner>
        </main>
        <main v-else class="page-changelog" :class="{ dark: store.dark }">
            <div class="changelog-header">
                <h1 class="type-title-lg">Changelog</h1>
                <div class="tabs changelog-tabs" role="tablist">
                    <button
                        type="button"
                        role="tab"
                        class="tab"
                        :class="{ selected: activeTab === 'ranked' }"
                        :aria-selected="activeTab === 'ranked'"
                        @click="switchTab('ranked')"
                    >
                        List
                    </button>
                    <button
                        type="button"
                        role="tab"
                        class="tab"
                        :class="{ selected: activeTab === 'created' }"
                        :aria-selected="activeTab === 'created'"
                        @click="switchTab('created')"
                    >
                        Created
                    </button>
                </div>
            </div>

            <div v-if="groupedEntries.length === 0" class="changelog-empty type-body">
                No changelog entries yet.
            </div>

            <div v-else class="changelog-groups">
                <section v-for="group in groupedEntries" :key="group.date" class="changelog-group">
                    <h2 class="changelog-date type-title-md">{{ group.date }}</h2>
                    <ul class="changelog-list">
                        <li
                            v-for="(entry, idx) in group.items"
                            :key="idx"
                            class="changelog-item type-body"
                            :class="'is-' + entryKind(entry)"
                        >
                            <span class="changelog-icon" :title="entryLabel(entry)" aria-hidden="true">
                                <!-- 1. Placed -->
                                <svg v-if="entryKind(entry) === 'placed'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M12 21s-6-5.35-6-11a6 6 0 0 1 12 0c0 5.65-6 11-6 11z" />
                                    <circle cx="12" cy="10" r="2.2" />
                                </svg>
                                <!-- 2a. Moved (Raised) -->
                                <svg v-else-if="entryKind(entry) === 'raised'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M12 19V5" />
                                    <path d="M6 11l6-6 6 6" />
                                </svg>
                                <!-- 2b. Moved (Lowered) -->
                                <svg v-else-if="entryKind(entry) === 'lowered'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M12 5v14" />
                                    <path d="M6 13l6 6 6-6" />
                                </svg>
                                <!-- 3. Removed -->
                                <svg v-else-if="entryKind(entry) === 'removed'" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <path d="M3 6h18" />
                                    <path d="M8 6V4h8v2" />
                                    <path d="M19 6l-1 14H6L5 6" />
                                    <path d="M10 11v6" />
                                    <path d="M14 11v6" />
                                </svg>
                                <!-- 4. Legacy -->
                                <svg v-else viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <rect x="3" y="4" width="18" height="5" rx="1.5" />
                                    <rect x="3" y="13" width="18" height="5" rx="1.5" />
                                    <circle cx="7" cy="6.5" r="0.8" fill="currentColor" stroke="none" />
                                    <circle cx="7" cy="15.5" r="0.8" fill="currentColor" stroke="none" />
                                </svg>
                            </span>

                            <span class="changelog-text">
                                <template v-for="(part, pIdx) in messageParts(entry)" :key="pIdx">
                                    <router-link
                                        v-if="part.kind === 'level-link'"
                                        class="changelog-level changelog-level-link"
                                        :to="levelLink(entry.file)"
                                    >
                                        {{ part.text }}
                                    </router-link>
                                    <strong v-else-if="part.kind === 'level'" class="changelog-level">
                                        {{ part.text }}
                                    </strong>
                                    <router-link
                                        v-else-if="part.kind === 'rank-link'"
                                        class="changelog-rank changelog-rank-link"
                                        :to="levelLink(part.targetSlug)"
                                        :title="'Go to #' + part.rankNum + (part.targetName ? ' (' + part.targetName + ')' : '')"
                                    >
                                        {{ part.text }}
                                    </router-link>
                                    <span v-else-if="part.kind === 'rank'" class="changelog-rank">
                                        {{ part.text }}
                                    </span>
                                    <span v-else>{{ part.text }}</span>
                                </template>
                            </span>
                        </li>
                    </ul>
                </section>

                <div v-if="hasMore" class="changelog-more-wrap">
                    <button type="button" class="changelog-more-btn type-label-lg" @click="visibleCount += PAGE_SIZE">
                        Show more ({{ orderedEntries.length - visibleCount }} remaining)
                    </button>
                </div>
            </div>
        </main>
    `,
    data: () => ({
        store,
        loading: true,
        activeTab: "ranked",
        rankedEntries: [],
        createdEntries: [],
        rankedList: [],
        createdList: [],
        visibleCount: PAGE_SIZE,
        PAGE_SIZE,
    }),
    computed: {
        orderedEntries() {
            const list = this.activeTab === "created" ? this.createdEntries : this.rankedEntries;
            return [...list].reverse();
        },
        slicedEntries() {
            return this.orderedEntries.slice(0, this.visibleCount);
        },
        hasMore() {
            return this.visibleCount < this.orderedEntries.length;
        },
        groupedEntries() {
            const groups = [];
            const map = new Map();
            for (const entry of this.slicedEntries) {
                const key = entry.date || "Unknown Date";
                if (!map.has(key)) {
                    const group = { date: key, items: [] };
                    map.set(key, group);
                    groups.push(group);
                }
                map.get(key).items.push(entry);
            }
            return groups;
        },
    },
    async mounted() {
        const [rankedJson, createdJson, rankedList, createdList] = await Promise.all([
            this.fetchJson("/data/_changelog.json"),
            this.fetchJson("/data/_created_changelog.json"),
            fetchList(),
            fetchCreated(),
        ]);
        this.rankedEntries = rankedJson;
        this.createdEntries = createdJson;
        this.rankedList = Array.isArray(rankedList) ? rankedList : [];
        this.createdList = Array.isArray(createdList) ? createdList : [];
        this.loading = false;
    },
    methods: {
        async fetchJson(url) {
            try {
                const res = await fetch(url, { cache: "no-store" });
                if (!res.ok) return [];
                const data = await res.json();
                return Array.isArray(data) ? data : [];
            } catch {
                return [];
            }
        },
        switchTab(tab) {
            if (this.activeTab === tab) return;
            this.activeTab = tab;
            this.visibleCount = PAGE_SIZE;
        },
        entryAtRank(rankNum) {
            if (!Number.isInteger(rankNum) || rankNum < 1) return null;
            const source = this.activeTab === "created" ? this.createdList : this.rankedList;
            const pair = source[rankNum - 1];
            if (!pair) return null;
            const [levelObj, errSlug] = pair;
            const slug = levelObj?.path || errSlug || null;
            if (!slug) return null;
            return {
                slug,
                name: levelObj?.name || null,
            };
        },
        newRankNumber(entry) {
            if (!entry) return null;
            if (typeof entry.new_rank === "number") return entry.new_rank;
            const matches = [...String(entry.message || "").matchAll(/#(\d+)/g)].map((m) => Number(m[1]));
            if (entry.type === "placed") return matches[0] ?? null;
            if (entry.type === "moved") return matches[1] ?? matches[0] ?? null;
            return null;
        },
        entryKind(entry) {
            if (!entry) return "placed";
            if (entry.type === "placed") return "placed";
            if (entry.type === "removed") return "removed";
            if (entry.type === "legacy") return "legacy";
            if (entry.type === "moved") {
                if (entry.direction === "raised" || entry.direction === "lowered") {
                    return entry.direction;
                }
                if (/\blowered\b/i.test(entry.message || "")) {
                    return "lowered";
                }
                if (typeof entry.old_rank === "number" && typeof entry.new_rank === "number") {
                    return entry.new_rank < entry.old_rank ? "raised" : "lowered";
                }
                return "raised";
            }
            return "placed";
        },
        entryLabel(entry) {
            const kind = this.entryKind(entry);
            const labels = {
                placed: "Placed",
                raised: "Raised",
                lowered: "Lowered",
                removed: "Removed",
                legacy: "Moved to Legacy",
            };
            return labels[kind] || "Update";
        },
        levelLink(slug) {
            const query = { level: slug };
            if (this.activeTab === "created") {
                query.tab = "created";
            }
            return { path: "/", query };
        },
        splitRanks(text, newRankNum) {
            if (!text) return [];
            const tokens = text.split(/(#\d+)/g).filter(Boolean);
            let matchedNewRank = false;

            return tokens.map((token) => {
                const match = token.match(/^#(\d+)$/);
                if (!match) {
                    return { kind: "text", text: token };
                }
                const num = Number(match[1]);
                if (!matchedNewRank && newRankNum !== null && num === newRankNum) {
                    matchedNewRank = true;
                    const target = this.entryAtRank(num);
                    if (target) {
                        return {
                            kind: "rank-link",
                            text: token,
                            rankNum: num,
                            targetSlug: target.slug,
                            targetName: target.name,
                        };
                    }
                }
                return { kind: "rank", text: token };
            });
        },
        messageParts(entry) {
            const msg = entry.message || "";
            const lvl = entry.level || "";
            const hasLink = Boolean(entry.file && entry.type !== "removed");
            const newRankNum = this.newRankNumber(entry);

            if (lvl && msg.startsWith(lvl)) {
                const rest = msg.slice(lvl.length);
                return [
                    { kind: hasLink ? "level-link" : "level", text: lvl },
                    ...this.splitRanks(rest, newRankNum),
                ];
            }

            return this.splitRanks(msg, newRankNum);
        },
    },
};