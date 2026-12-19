// MySQL 优化：分库分表 / 索引效果 实践演示
(function () {
    'use strict';

    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    const tokens = new WeakMap();
    function nextToken(el) {
        const token = (tokens.get(el) || 0) + 1;
        tokens.set(el, token);
        return token;
    }
    function isActive(el, token) {
        return tokens.get(el) === token && document.body.contains(el);
    }

    function makeTable(title, columns, rows, left, top) {
        const wrap = document.createElement('div');
        wrap.style.cssText = `position:absolute;left:${left};top:${top};background:#fff;border:1px solid #cfd8dc;border-radius:8px;padding:8px 10px;box-shadow:0 2px 8px rgba(0,0,0,.08);transition:opacity .3s;font-size:12px;max-width:calc(100% - 20px);overflow:hidden;`;
        const h = document.createElement('div');
        h.textContent = title;
        h.style.cssText = 'font-weight:700;color:#1565c0;margin-bottom:6px;font-size:13px;white-space:nowrap;';
        wrap.appendChild(h);
        const table = document.createElement('table');
        table.style.cssText = 'border-collapse:collapse;font-size:12px;';
        const thead = document.createElement('thead');
        const trh = document.createElement('tr');
        columns.forEach((c) => {
            const th = document.createElement('th');
            th.textContent = c;
            th.style.cssText = 'border:1px solid #cfd8dc;padding:3px 7px;background:#e3f2fd;white-space:nowrap;';
            trh.appendChild(th);
        });
        thead.appendChild(trh);
        table.appendChild(thead);
        const tbody = document.createElement('tbody');
        rows.forEach((r) => {
            const tr = document.createElement('tr');
            r.forEach((v) => {
                const td = document.createElement('td');
                td.textContent = v;
                td.style.cssText = 'border:1px solid #cfd8dc;padding:3px 7px;white-space:nowrap;transition:background .3s;';
                tr.appendChild(td);
            });
            tbody.appendChild(tr);
        });
        table.appendChild(tbody);
        wrap.appendChild(table);
        return { wrap, tbody };
    }

    function logTo(el, message, status) {
        if (!el) return;
        if (typeof addLog === 'function') {
            addLog(el, message, status);
        } else {
            const line = document.createElement('div');
            line.textContent = message;
            el.appendChild(line);
            el.scrollTop = el.scrollHeight;
        }
    }

    // ---------- 分库分表演示 ----------
    async function runShardingDemo() {
        const view = document.getElementById('sharding-view');
        const logs = document.getElementById('sharding-logs');
        const typeEl = document.getElementById('sharding-type');
        if (!view || !logs) return;
        const type = typeEl ? typeEl.value : 'vertical';
        const token = nextToken(view);
        view.innerHTML = '';
        logs.innerHTML = '';

        const caption = document.createElement('div');
        caption.style.cssText = 'position:absolute;right:12px;top:8px;font-size:12px;color:#607d8b;';
        view.appendChild(caption);

        if (type === 'vertical') {
            caption.textContent = '垂直拆分：按业务/字段拆表拆库';
            logTo(logs, '开始演示：垂直拆分', 'info');
            const t = makeTable('单表 users（用户 + 订单 + 收藏）',
                ['用户ID', '用户名', '地址', '订单历史', '收藏商品'],
                [['1001', 'user1', '北京', '订单1,订单2', '商品1,商品2'], ['1002', 'user2', '上海', '订单3,订单4', '商品3,商品4']],
                20, 30);
            view.appendChild(t.wrap);
            await sleep(900);
            if (!isActive(view, token)) return;
            logTo(logs, '1. 原始单表字段过多、数据混杂，读写压力集中', 'warning');
            await sleep(800);
            if (!isActive(view, token)) return;

            const dbA = makeTable('user_db.users（基础信息）',
                ['用户ID', '用户名', '地址'], [['1001', 'user1', '北京'], ['1002', 'user2', '上海']], 20, 190);
            const dbB = makeTable('order_db.user_orders（订单/收藏）',
                ['用户ID', '订单历史', '收藏商品'], [['1001', '订单1,订单2', '商品1,商品2'], ['1002', '订单3,订单4', '商品3,商品4']], 330, 190);
            t.wrap.style.opacity = '0.35';
            view.appendChild(dbA.wrap);
            await sleep(700);
            if (!isActive(view, token)) return;
            view.appendChild(dbB.wrap);
            logTo(logs, '2. 按业务拆分为用户库与订单库，冷热数据分离、便于扩展', 'success');
        } else if (type === 'hybrid') {
            caption.textContent = '混合拆分：先垂直分库，再水平分表';
            logTo(logs, '开始演示：混合拆分', 'info');
            const t = makeTable('order_db.orders（全量订单表）',
                ['订单ID', '用户ID', '金额'], [['1', '1001', '99'], ['2', '1002', '199'], ['3', '1001', '59'], ['4', '1002', '299']],
                20, 30);
            view.appendChild(t.wrap);
            await sleep(900);
            if (!isActive(view, token)) return;
            logTo(logs, '1. 先按业务垂直拆出订单库', 'info');
            t.wrap.style.opacity = '0.35';
            const s0 = makeTable('orders_0（订单ID % 2 = 0）',
                ['订单ID', '用户ID', '金额'], [['2', '1002', '199'], ['4', '1002', '299']], 20, 190);
            const s1 = makeTable('orders_1（订单ID % 2 = 1）',
                ['订单ID', '用户ID', '金额'], [['1', '1001', '99'], ['3', '1001', '59']], 330, 190);
            view.appendChild(s0.wrap);
            await sleep(600);
            if (!isActive(view, token)) return;
            view.appendChild(s1.wrap);
            logTo(logs, '2. 再按订单ID取模水平分表，单表数据量可控', 'success');
        } else {
            caption.textContent = '水平拆分：按行分散到多张表/多个库';
            logTo(logs, '开始演示：水平拆分', 'info');
            const rows = [];
            for (let i = 1; i <= 6; i++) rows.push([String(i), 'user' + i, String(50 + i * 10)]);
            const t = makeTable('orders（600 万行）', ['订单ID', '用户', '金额'], rows, 20, 30);
            view.appendChild(t.wrap);
            await sleep(900);
            if (!isActive(view, token)) return;
            logTo(logs, '1. 单表数据量过大，查询与备份越来越慢', 'warning');
            t.wrap.style.opacity = '0.35';
            const even = makeTable('orders_0（偶数订单 → 库0）', ['订单ID', '用户', '金额'], rows.filter((r) => +r[0] % 2 === 0), 20, 200);
            const odd = makeTable('orders_1（奇数订单 → 库1）', ['订单ID', '用户', '金额'], rows.filter((r) => +r[0] % 2 === 1), 330, 200);
            view.appendChild(even.wrap);
            await sleep(600);
            if (!isActive(view, token)) return;
            view.appendChild(odd.wrap);
            logTo(logs, '2. 按分片键路由，每张表只保留一部分数据', 'success');
        }
        await sleep(400);
        if (!isActive(view, token)) return;
        logTo(logs, '拆分后注意：避免跨库 JOIN，必要时通过字段冗余或应用层聚合解决', 'info');
    }

    // ---------- 索引效果演示 ----------
    async function runIndexDemo() {
        const view = document.getElementById('index-view');
        const logs = document.getElementById('index-logs');
        const typeEl = document.getElementById('index-type');
        if (!view || !logs) return;
        const type = typeEl ? typeEl.value : 'btree';
        const token = nextToken(view);
        view.innerHTML = '';
        logs.innerHTML = '';

        const data = [
            { id: 1, name: 'user1', city: '北京', age: 25 },
            { id: 2, name: 'user2', city: '上海', age: 30 },
            { id: 3, name: 'user3', city: '广州', age: 35 },
            { id: 4, name: 'user4', city: '深圳', age: 40 },
            { id: 5, name: 'user5', city: '北京', age: 28 },
            { id: 6, name: 'user6', city: '杭州', age: 31 }
        ];
        const table = makeTable('users 表', ['ID', '用户名', '城市', '年龄'],
            data.map((d) => [String(d.id), d.name, d.city, String(d.age)]), 20, 30);
        view.appendChild(table.wrap);

        const info = document.createElement('div');
        info.style.cssText = 'position:absolute;left:20px;bottom:12px;right:20px;font-size:13px;color:#455a64;background:#fff;border:1px solid #cfd8dc;border-radius:6px;padding:8px 12px;line-height:1.6;';
        view.appendChild(info);

        if (type === 'btree') {
            logTo(logs, '开始演示：B+ 树索引（WHERE city = "北京"）', 'info');
            info.textContent = 'SQL：SELECT * FROM users WHERE city = \'北京\'  ·  无索引 → 全表扫描';
            await sleep(900);
            if (!isActive(view, token)) return;
            let matched = 0;
            const rowEls = table.tbody.querySelectorAll('tr');
            for (let i = 0; i < rowEls.length; i++) {
                if (!isActive(view, token)) return;
                rowEls[i].querySelectorAll('td').forEach((td) => { td.style.background = '#ffcdd2'; });
                logTo(logs, `全表扫描第 ${i + 1} 行：id=${data[i].id}，city=${data[i].city}`, 'warning');
                if (data[i].city === '北京') matched++;
                await sleep(420);
                rowEls[i].querySelectorAll('td').forEach((td) => { td.style.background = ''; });
            }
            logTo(logs, `扫描完成：共检查 ${data.length} 行，命中 ${matched} 行（type = ALL）`, 'warning');
            await sleep(800);
            if (!isActive(view, token)) return;

            info.textContent = '创建索引：CREATE INDEX idx_city ON users(city)  ·  B+ 树定位 → 回表读取 2 行';
            logTo(logs, '为 city 字段建立 B+ 树索引，按城市有序组织索引项', 'info');
            await sleep(900);
            if (!isActive(view, token)) return;
            for (let i = 0; i < rowEls.length; i++) {
                if (!isActive(view, token)) return;
                if (data[i].city === '北京') {
                    rowEls[i].querySelectorAll('td').forEach((td) => { td.style.background = '#c8e6c9'; });
                    logTo(logs, `索引命中 id=${data[i].id}，回表读取整行`, 'success');
                    await sleep(500);
                }
            }
            logTo(logs, `使用索引后只扫描 2 行（type = ref, key = idx_city），效率大幅提升`, 'success');
        } else if (type === 'hash') {
            logTo(logs, '开始演示：Hash 索引（等值查询）', 'info');
            info.textContent = 'Hash 索引：对索引键做哈希 → 直接定位到对应行（仅支持等值查询）';
            await sleep(700);
            if (!isActive(view, token)) return;
            const rowEls = table.tbody.querySelectorAll('tr');
            logTo(logs, '计算 hash("北京") → 定位到哈希桶 0x3F2A', 'info');
            await sleep(700);
            if (!isActive(view, token)) return;
            for (let i = 0; i < rowEls.length; i++) {
                if (!isActive(view, token)) return;
                if (data[i].city === '北京') {
                    rowEls[i].querySelectorAll('td').forEach((td) => { td.style.background = '#c8e6c9'; });
                    logTo(logs, `哈希桶命中 id=${data[i].id}，直接读取该行`, 'success');
                    await sleep(450);
                }
            }
            logTo(logs, 'Hash 索引等值查询 O(1)，但不支持范围查询与排序', 'info');
        } else {
            logTo(logs, '开始演示：全文索引（MATCH ... AGAINST）', 'info');
            info.textContent = '全文索引：对文本分词建立倒排索引，例如为用户名/简介字段建立 FULLTEXT 索引';
            await sleep(700);
            if (!isActive(view, token)) return;
            const rowEls = table.tbody.querySelectorAll('tr');
            const hits = [0, 2, 4];
            logTo(logs, '分词并检索关键词 "user" → 从倒排索引中取出命中文档 ID：1, 3, 5', 'info');
            await sleep(700);
            if (!isActive(view, token)) return;
            for (const i of hits) {
                if (!isActive(view, token)) return;
                rowEls[i].querySelectorAll('td').forEach((td) => { td.style.background = '#c8e6c9'; });
                logTo(logs, `命中 id=${data[i].id}（${data[i].name}）`, 'success');
                await sleep(420);
            }
            logTo(logs, '全文索引适合文章、简介等大段文本的模糊搜索，注意最小分词长度与停用词配置', 'info');
        }
    }

    document.addEventListener('DOMContentLoaded', function () {
        const startSharding = document.getElementById('start-sharding');
        const resetSharding = document.getElementById('reset-sharding');
        const startIndex = document.getElementById('start-index');
        const resetIndex = document.getElementById('reset-index');

        if (startSharding) startSharding.addEventListener('click', runShardingDemo);
        if (resetSharding) {
            resetSharding.addEventListener('click', function () {
                const view = document.getElementById('sharding-view');
                const logs = document.getElementById('sharding-logs');
                if (view) { nextToken(view); view.innerHTML = ''; }
                if (logs) logs.innerHTML = '';
            });
        }
        if (startIndex) startIndex.addEventListener('click', runIndexDemo);
        if (resetIndex) {
            resetIndex.addEventListener('click', function () {
                const view = document.getElementById('index-view');
                const logs = document.getElementById('index-logs');
                if (view) { nextToken(view); view.innerHTML = ''; }
                if (logs) logs.innerHTML = '';
            });
        }
    });
})();
