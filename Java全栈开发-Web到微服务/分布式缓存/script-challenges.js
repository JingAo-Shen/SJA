// 分布式缓存：面临的挑战 & 动态模拟演示
(function () {
    'use strict';

    const PATTERN_NAMES = {
        'cache-aside': 'Cache Aside 模式',
        'read-through': 'Read Through 模式',
        'write-through': 'Write Through 模式',
        'write-behind': 'Write Behind 模式'
    };

    const SCENARIO_NAMES = {
        'normal': '正常场景',
        'high-concurrency': '高并发场景',
        'node-failure': '节点故障',
        'data-sync': '数据同步'
    };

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

    function prepare(container) {
        if (!container) return null;
        container.innerHTML = '';
        const parent = container.parentElement || container;
        const old = parent.querySelector('.demo-logs');
        if (old) old.remove();
        const logs = document.createElement('div');
        logs.className = 'demo-logs';
        parent.appendChild(logs);
        return logs;
    }

    function placeNode(container, id, text, type, left, top) {
        const node = createNode(id, text, type);
        node.style.left = left;
        node.style.top = top;
        container.appendChild(node);
        return node;
    }

    function bubble(container, text, left, top) {
        const msg = createMessage(text);
        msg.style.left = left;
        msg.style.top = top;
        container.appendChild(msg);
        return msg;
    }

    // 1. 一致性问题
    async function runConsistencyIssues() {
        const container = document.getElementById('consistency-issues-diagram');
        const token = nextToken(container);
        const logs = prepare(container);
        if (!logs) return;

        const app = placeNode(container, 'ci-app', 'Application', 1, '30px', '95px');
        const cache = placeNode(container, 'ci-cache', 'Cache', 2, '250px', '35px');
        const db = placeNode(container, 'ci-db', 'Database', 3, '250px', '160px');
        container.appendChild(drawLine(150, 120, 250, 65));
        container.appendChild(drawLine(150, 145, 250, 190));

        addLog(logs, '开始演示：缓存与数据库一致性', 'info');
        await sleep(500);
        if (!isActive(container, token)) return;

        app.style.boxShadow = '0 0 0 3px rgba(33,150,243,0.45)';
        const write = bubble(container, '① 更新数据库', '60px', '15px');
        db.style.boxShadow = '0 0 0 3px rgba(76,175,80,0.45)';
        addLog(logs, '1. 应用先更新数据库：库存 10 → 9', 'info');
        await sleep(900);
        if (!isActive(container, token)) return;

        write.textContent = '② 删除缓存失败';
        write.style.left = '180px';
        write.style.top = '90px';
        addLog(logs, '2. 删除缓存时网络异常，缓存仍为旧值 10', 'error');
        cache.style.boxShadow = '0 0 0 3px rgba(244,67,54,0.45)';
        await sleep(900);
        if (!isActive(container, token)) return;

        const read = bubble(container, '③ 读到旧数据 10', '20px', '175px');
        addLog(logs, '3. 后续读请求命中缓存，读到旧数据 10 → 数据不一致', 'error');
        await sleep(900);
        if (!isActive(container, token)) return;

        write.remove();
        read.remove();
        cache.style.boxShadow = '';
        db.style.boxShadow = '';
        app.style.boxShadow = '';
        addLog(logs, '常用方案：延迟双删、删除缓存重试、订阅 Binlog 异步删除（Cache Aside）', 'success');
    }

    // 2. 缓存雪崩
    async function runAvalanche() {
        const container = document.getElementById('avalanche-diagram');
        const token = nextToken(container);
        const logs = prepare(container);
        if (!logs) return;

        const app = placeNode(container, 'av-app', 'Application', 1, '20px', '95px');
        const cache1 = placeNode(container, 'av-cache1', 'Cache 1', 2, '220px', '30px');
        const cache2 = placeNode(container, 'av-cache2', 'Cache 2', 2, '220px', '100px');
        const db = placeNode(container, 'av-db', 'Database', 3, '420px', '95px');

        addLog(logs, '开始演示：缓存雪崩', 'info');
        await sleep(500);
        if (!isActive(container, token)) return;

        cache1.textContent = 'Cache 1（已过期）';
        cache2.textContent = 'Cache 2（已过期）';
        cache1.style.backgroundColor = '#ffcdd2';
        cache2.style.backgroundColor = '#ffcdd2';
        addLog(logs, '1. 大量缓存 Key 在同一时间过期', 'warning');
        await sleep(800);
        if (!isActive(container, token)) return;

        for (let i = 1; i <= 4; i++) {
            if (!isActive(container, token)) return;
            app.style.transform = 'translateX(40px)';
            addLog(logs, `2. 第 ${i} 批请求缓存未命中，全部打到数据库`, 'error');
            await sleep(350);
            app.style.transform = '';
        }
        db.style.boxShadow = '0 0 0 4px rgba(244,67,54,0.55)';
        addLog(logs, '3. 数据库瞬时压力骤增，可能被压垮', 'error');
        await sleep(700);
        if (!isActive(container, token)) return;

        db.style.boxShadow = '';
        cache1.style.backgroundColor = '';
        cache2.style.backgroundColor = '';
        cache1.textContent = 'Cache 1';
        cache2.textContent = 'Cache 2';
        addLog(logs, '解决方案：过期时间加随机值、多级缓存、熔断降级、缓存预热', 'success');
    }

    // 3. 缓存穿透
    async function runPenetration() {
        const container = document.getElementById('penetration-diagram');
        const token = nextToken(container);
        const logs = prepare(container);
        if (!logs) return;

        const app = placeNode(container, 'pe-app', 'Application', 1, '20px', '95px');
        const cache = placeNode(container, 'pe-cache', 'Cache', 2, '220px', '35px');
        const db = placeNode(container, 'pe-db', 'Database', 3, '250px', '160px');
        container.appendChild(drawLine(140, 120, 220, 65));
        container.appendChild(drawLine(140, 145, 250, 190));

        addLog(logs, '开始演示：缓存穿透', 'info');
        await sleep(400);
        if (!isActive(container, token)) return;

        for (let i = 1; i <= 3; i++) {
            if (!isActive(container, token)) return;
            const msg = bubble(container, `查询不存在的 id=${1000 + i}`, '10px', '10px');
            const miss = bubble(container, 'Cache Miss', '190px', '95px');
            addLog(logs, `第 ${i} 次请求：缓存未命中 → 直接查询数据库`, 'warning');
            await sleep(500);
            if (!isActive(container, token)) return;
            miss.textContent = '数据库也无此数据';
            db.style.boxShadow = '0 0 0 3px rgba(244,67,54,0.5)';
            await sleep(450);
            db.style.boxShadow = '';
            msg.remove();
            miss.remove();
        }
        addLog(logs, '恶意请求始终查不到数据，每次都会打到数据库 → 缓存形同虚设', 'error');
        await sleep(400);
        if (!isActive(container, token)) return;
        addLog(logs, '解决方案：缓存空对象（短 TTL）、布隆过滤器、参数校验', 'success');
    }

    // 4. 热点缓存
    async function runHotspot() {
        const container = document.getElementById('hotspot-diagram');
        const token = nextToken(container);
        const logs = prepare(container);
        if (!logs) return;

        const app = placeNode(container, 'hs-app', 'Application', 1, '20px', '95px');
        const cache1 = placeNode(container, 'hs-cache1', 'Cache 1', 2, '230px', '35px');
        const cache2 = placeNode(container, 'hs-cache2', 'Cache 2', 2, '230px', '160px');
        const db = placeNode(container, 'hs-db', 'Database', 3, '430px', '95px');

        addLog(logs, '开始演示：热点缓存', 'info');
        await sleep(400);
        if (!isActive(container, token)) return;

        cache1.textContent = 'Cache 1（热点 Key）';
        cache1.style.backgroundColor = '#ffe0b2';
        for (let i = 1; i <= 4; i++) {
            if (!isActive(container, token)) return;
            const msg = bubble(container, `热点请求 ×${i}`, '100px', (20 + i * 12) + '%');
            addLog(logs, `大量请求集中访问同一个热点 Key（第 ${i} 轮）`, 'warning');
            await sleep(420);
            msg.remove();
        }
        cache1.style.boxShadow = '0 0 0 4px rgba(244,67,54,0.55)';
        addLog(logs, '单个缓存节点负载过高，成为系统瓶颈', 'error');
        await sleep(700);
        if (!isActive(container, token)) return;

        cache1.style.boxShadow = '';
        cache1.style.backgroundColor = '';
        cache1.textContent = 'Cache 1';
        cache2.style.boxShadow = '0 0 0 3px rgba(76,175,80,0.45)';
        addLog(logs, '解决方案：本地缓存（L1）、热点 Key 多副本、限流与预热', 'success');
        await sleep(500);
        cache2.style.boxShadow = '';
    }

    // 动态模拟区
    function initSimulation() {
        const view = document.getElementById('simulation-view');
        const logs = document.getElementById('simulation-logs');
        const patternSelect = document.getElementById('cache-pattern');
        const scenarioSelect = document.getElementById('scenario');
        const startBtn = document.getElementById('start-simulation');
        const resetBtn = document.getElementById('reset-simulation');
        if (!view || !logs || !patternSelect || !scenarioSelect || !startBtn || !resetBtn) return;

        resetBtn.addEventListener('click', () => {
            nextToken(view);
            view.innerHTML = '';
            logs.innerHTML = '';
            addLog(logs, `已重置 · 当前模式：${PATTERN_NAMES[patternSelect.value]} · 场景：${SCENARIO_NAMES[scenarioSelect.value]}`, 'info');
        });

        startBtn.addEventListener('click', async () => {
            const token = nextToken(view);
            const pattern = patternSelect.value;
            const scenario = scenarioSelect.value;
            view.innerHTML = '';
            logs.innerHTML = '';

            addLog(logs, `开始模拟：${PATTERN_NAMES[pattern]} · ${SCENARIO_NAMES[scenario]}`, 'info');

            const app = placeNode(view, 'sim-app', 'Application', 1, '8%', '40%');
            const cache = placeNode(view, 'sim-cache', 'Cache', 2, '40%', '18%');
            const db = placeNode(view, 'sim-db', 'Database', 3, '72%', '40%');
            view.appendChild(drawLine(100, 190, 350, 100));
            view.appendChild(drawLine(100, 230, 350, 330));
            await sleep(350);
            if (!isActive(view, token)) return;

            const steps = buildSteps(pattern, scenario);
            for (const step of steps) {
                if (!isActive(view, token)) return;
                const msg = createMessage(step.msg);
                msg.style.left = step.left || '30%';
                msg.style.top = step.top || '8%';
                view.appendChild(msg);
                if (step.target === 'cache') cache.style.boxShadow = '0 0 0 3px rgba(76,175,80,0.45)';
                if (step.target === 'db') db.style.boxShadow = '0 0 0 3px rgba(33,150,243,0.45)';
                if (step.target === 'app') app.style.boxShadow = '0 0 0 3px rgba(255,152,0,0.45)';
                addLog(logs, step.text, step.status || 'info');
                await sleep(step.wait || 650);
                cache.style.boxShadow = '';
                db.style.boxShadow = '';
                app.style.boxShadow = '';
                msg.remove();
            }
            if (!isActive(view, token)) return;
            addLog(logs, '模拟结束', 'success');
        });
    }

    function buildSteps(pattern, scenario) {
        const steps = [];
        const push = (msg, text, status, target, left, top, wait) =>
            steps.push({ msg, text, status, target, left, top, wait });

        if (scenario === 'node-failure') {
            push('节点故障！', '缓存节点故障，请求自动降级或转发到其他节点', 'error', 'cache', '36%', '5%', 750);
        }
        if (scenario === 'high-concurrency') {
            push('高并发流量', '高并发请求进入，热点数据优先走缓存', 'warning', 'app', '6%', '72%', 650);
        }
        if (scenario === 'data-sync') {
            push('数据同步中…', '主从节点异步同步数据，短暂延迟内可能读到旧值', 'warning', 'cache', '36%', '5%', 700);
        }

        switch (pattern) {
            case 'read-through':
                push('读取数据', '应用只访问缓存，缓存未命中时由缓存层负责加载数据库', 'info', 'app', '8%', '72%', 600);
                push('Cache Miss', '缓存未命中，缓存层回源查询数据库', 'warning', 'db', '64%', '70%', 750);
                push('写入缓存', '数据库返回结果并写入缓存，后续请求直接命中', 'success', 'cache', '36%', '5%', 700);
                break;
            case 'write-through':
                push('写入数据', '写请求同时写入缓存与数据库（同步写）', 'info', 'app', '8%', '72%', 600);
                push('同步写 Cache', '先更新缓存，保持缓存数据最新', 'info', 'cache', '36%', '5%', 650);
                push('同步写 DB', '再同步写入数据库，一致性较好但写延迟略高', 'success', 'db', '64%', '70%', 750);
                break;
            case 'write-behind':
                push('写入数据', '写请求只写缓存，立即返回，体验更快', 'info', 'app', '8%', '72%', 600);
                push('写入 Cache', '数据先写入缓存并标记为待落库', 'info', 'cache', '36%', '5%', 650);
                push('异步批量落库', '后台异步批量写入数据库，吞吐高但故障时可能丢数据', 'success', 'db', '64%', '70%', 750);
                break;
            case 'cache-aside':
            default:
                push('读取数据', 'Cache Aside：先查缓存，未命中再查数据库并回填缓存', 'info', 'app', '8%', '72%', 600);
                push('Cache Miss', '缓存未命中，回源查询数据库', 'warning', 'db', '64%', '70%', 700);
                push('回填缓存', '将查询结果写入缓存，设置合理过期时间', 'success', 'cache', '36%', '5%', 700);
                break;
        }

        if (scenario === 'data-sync') {
            push('一致性校验', '通过延迟双删 / Binlog 订阅保证最终一致', 'success', 'db', '64%', '70%', 700);
        }
        return steps;
    }

    document.addEventListener('DOMContentLoaded', () => {
        const bind = (id, handler) => {
            const btn = document.getElementById(id);
            if (btn) btn.addEventListener('click', handler);
        };
        bind('consistency-issues-demo-btn', runConsistencyIssues);
        bind('avalanche-demo-btn', runAvalanche);
        bind('penetration-demo-btn', runPenetration);
        bind('hotspot-demo-btn', runHotspot);
        initSimulation();
    });
})();
