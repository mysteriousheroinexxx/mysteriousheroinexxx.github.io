(() => {
    const indexEl = document.getElementById('threads-index');
    const listEl = document.getElementById('threads-list');

    if (indexEl && listEl) {
        initThreadsDirectory(indexEl, listEl);
    }

    const entriesEl = document.getElementById('thread-entries');
    if (entriesEl) {
        initThreadSort(entriesEl);
    }

    function initThreadsDirectory(indexNode, listNode) {
        let threadsData = [];
        try {
            threadsData = JSON.parse(indexNode.textContent || '[]');
        } catch (err) {
            console.error('Failed to parse threads index:', err);
            return;
        }

        const dataByUrl = new Map(threadsData.map((t) => [t.url, t]));
        const cards = Array.from(listNode.querySelectorAll('.thread-card'));
        const searchInput = document.getElementById('threads-search');
        const resetBtn = document.getElementById('threads-reset');
        const statusEl = document.getElementById('threads-status');
        const emptyEl = document.getElementById('threads-empty');
        const allChip = document.querySelector('.tag-chip[data-tag=""]');
        const tagChips = Array.from(document.querySelectorAll('.tag-chip[data-tag]:not([data-tag=""])'));
        const cardTagBadges = Array.from(listNode.querySelectorAll('.tag-badge[data-tag]'));

        const activeTags = new Set();
        let query = '';

        const params = new URLSearchParams(window.location.search);
        for (const raw of params.getAll('tag')) {
            for (const part of raw.split(',')) {
                const tag = part.trim().toUpperCase();
                if (tag) activeTags.add(tag);
            }
        }
        if (params.has('q')) {
            query = params.get('q') || '';
            if (searchInput) searchInput.value = query;
        }

        function buildThreadHaystack(thread) {
            return [
                thread.title || '',
                thread.description || '',
                ...(thread.tags || []),
            ].join(' ').toLowerCase();
        }

        function buildEntryHaystack(entry) {
            return [
                entry.title || '',
                entry.description || '',
                ...(entry.tags || []),
                ...(entry.headings || []),
            ].join(' ').toLowerCase();
        }

        function matchesTokens(haystack, tokens) {
            return tokens.every((tok) => haystack.includes(tok));
        }

        function renderMatchesList(container, matchedEntries) {
            container.replaceChildren();
            if (!matchedEntries.length) {
                container.hidden = true;
                return;
            }
            for (const entry of matchedEntries) {
                const li = document.createElement('li');
                const link = document.createElement('a');
                link.href = entry.url;
                link.textContent = entry.title;
                li.appendChild(link);
                if (entry.date) {
                    const meta = document.createElement('span');
                    meta.className = 'thread-match-date';
                    meta.textContent = ` (${entry.date})`;
                    li.appendChild(meta);
                }
                container.appendChild(li);
            }
            container.hidden = false;
        }

        function syncUrl() {
            const next = new URLSearchParams();
            for (const tag of activeTags) {
                next.append('tag', tag);
            }
            if (query.trim()) {
                next.set('q', query.trim());
            }
            const qs = next.toString();
            const target = qs ? `${window.location.pathname}?${qs}` : window.location.pathname;
            window.history.replaceState(null, '', target);
        }

        function updateTagButtons() {
            if (allChip) {
                allChip.setAttribute('aria-pressed', activeTags.size === 0 ? 'true' : 'false');
            }
            for (const btn of [...tagChips, ...cardTagBadges]) {
                const tag = (btn.dataset.tag || '').toUpperCase();
                btn.setAttribute('aria-pressed', activeTags.has(tag) ? 'true' : 'false');
            }
        }

        function applyFilters(pushUrl = true) {
            const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
            let visibleCount = 0;
            let totalMatchedEntries = 0;

            for (const card of cards) {
                const url = card.dataset.threadUrl;
                const thread = dataByUrl.get(url);
                if (!thread) continue;

                const threadTags = new Set((thread.tags || []).map((t) => String(t).toUpperCase()));
                const tagsMatch = Array.from(activeTags).every((t) => threadTags.has(t));

                const matchesEl = card.querySelector('.thread-matches');
                let searchMatches = true;
                let matchedEntries = [];

                if (tokens.length > 0) {
                    const threadHaystack = buildThreadHaystack(thread);
                    const threadSelfMatches = matchesTokens(threadHaystack, tokens);

                    matchedEntries = (thread.entries || []).filter((entry) => {
                        const entryHaystack = buildEntryHaystack(entry);
                        return matchesTokens(`${threadHaystack} ${entryHaystack}`, tokens) &&
                            matchesTokens(entryHaystack, tokens.filter((tok) => !threadHaystack.includes(tok))) ;
                    });

                    // If tokens only matched the thread itself (e.g. searching the thread name),
                    // keep matchedEntries empty unless an entry itself also matches at least one token.
                    if (threadSelfMatches) {
                        matchedEntries = (thread.entries || []).filter((entry) =>
                            matchesTokens(buildEntryHaystack(entry), tokens)
                        );
                    }

                    searchMatches = threadSelfMatches || matchedEntries.length > 0;
                }

                const isVisible = tagsMatch && searchMatches;
                card.hidden = !isVisible;
                if (matchesEl) {
                    renderMatchesList(matchesEl, isVisible ? matchedEntries : []);
                }

                if (isVisible) {
                    visibleCount += 1;
                    totalMatchedEntries += matchedEntries.length;
                }
            }

            if (emptyEl) {
                emptyEl.hidden = visibleCount > 0;
            }

            if (resetBtn) {
                resetBtn.hidden = activeTags.size === 0 && !query.trim();
            }

            if (statusEl) {
                const total = cards.length;
                const threadWord = visibleCount === 1 ? 'thread' : 'threads';
                let text = `Showing ${visibleCount} of ${total} ${threadWord}`;
                if (activeTags.size === 0 && !query.trim()) {
                    text = `Showing ${total} ${total === 1 ? 'thread' : 'threads'}`;
                } else if (tokens.length > 0 && totalMatchedEntries > 0) {
                    const entryWord = totalMatchedEntries === 1 ? 'matching entry' : 'matching entries';
                    text += ` · ${totalMatchedEntries} ${entryWord}`;
                }
                statusEl.textContent = text;
            }

            updateTagButtons();
            if (pushUrl) {
                syncUrl();
            }
        }

        function toggleTag(rawTag) {
            const tag = (rawTag || '').trim().toUpperCase();
            if (!tag) {
                activeTags.clear();
            } else if (activeTags.has(tag)) {
                activeTags.delete(tag);
            } else {
                activeTags.add(tag);
            }
            applyFilters(true);
        }

        if (allChip) {
            allChip.addEventListener('click', () => toggleTag(''));
        }
        for (const btn of [...tagChips, ...cardTagBadges]) {
            btn.addEventListener('click', () => toggleTag(btn.dataset.tag));
        }

        if (searchInput) {
            searchInput.addEventListener('input', () => {
                query = searchInput.value;
                applyFilters(true);
            });
        }

        if (resetBtn) {
            resetBtn.addEventListener('click', () => {
                activeTags.clear();
                query = '';
                if (searchInput) searchInput.value = '';
                applyFilters(true);
            });
        }

        applyFilters(false);
    }

    function initThreadSort(entriesNode) {
        const sortBtns = Array.from(document.querySelectorAll('.sort-btn[data-sort]'));
        if (!sortBtns.length) return;

        const defaultOrder = entriesNode.dataset.order === 'asc' ? 'asc' : 'desc';

        function applySort(order) {
            const items = Array.from(entriesNode.querySelectorAll('.thread-entry'));
            items.sort((a, b) => {
                const dateA = Number(a.dataset.date || 0);
                const dateB = Number(b.dataset.date || 0);
                if (dateA !== dateB) {
                    return order === 'asc' ? dateA - dateB : dateB - dateA;
                }
                const idxA = Number(a.dataset.index || 0);
                const idxB = Number(b.dataset.index || 0);
                return order === defaultOrder ? idxA - idxB : idxB - idxA;
            });

            for (const item of items) {
                entriesNode.appendChild(item);
            }

            entriesNode.dataset.order = order;
            for (const btn of sortBtns) {
                btn.setAttribute('aria-pressed', btn.dataset.sort === order ? 'true' : 'false');
            }
        }

        const params = new URLSearchParams(window.location.search);
        const requestedOrder = params.get('order');
        if (requestedOrder === 'asc' || requestedOrder === 'desc') {
            applySort(requestedOrder);
        }

        for (const btn of sortBtns) {
            btn.addEventListener('click', () => {
                const order = btn.dataset.sort === 'asc' ? 'asc' : 'desc';
                applySort(order);
            });
        }
    }
})();
