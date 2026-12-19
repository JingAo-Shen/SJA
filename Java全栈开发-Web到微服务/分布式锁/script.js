// 分布式锁教学演示脚本
(function () {
    'use strict';

    const $ = (sel, root = document) => root.querySelector(sel);
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

    const LOCK_NAMES = {
        redis: 'Redis 分布式锁',
        zookeeper: 'ZooKeeper 分布式锁',
        database: '数据库分布式锁',
        redlock: 'Redlock 算法'
    };

    const SCENARIO_NAMES = {
        normal: '正常场景',
        'client-crash': '客户端崩溃',
        'network-delay': '网络延迟',
        'high-concurrency': '高并发场景'
    };

    // 每个容器独立的任务令牌，重复点击时自动终止上一次动画
    const tokens = new WeakMap();
    function nextToken(container) {
        const token = (tokens.get(container) || 0) + 1;
        tokens.set(container, token);
        return token;
    }
    function isActive(container, token) {
        return tokens.get(container) === token && document.body.contains(container);
    }

    function make(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function addNode(parent, text, className, left, top) {
        const node = make('div', className, text);
        node.style.left = left;
        node.style.top = top;
        node.style.opacity = '0';
        parent.appendChild(node);
        requestAnimationFrame(() => { node.style.opacity = '1'; });
        return node;
    }

    function addLockIcon(parent, left, top, locked = true) {
        const icon = make('div', 'lock-icon' + (locked ? '' : ' unlocked'), locked ? '🔒' : '🔓');
        icon.style.left = left;
        icon.style.top = top;
        parent.appendChild(icon);
        return icon;
    }

    function setLock(icon, locked) {
        icon.textContent = locked ? '🔒' : '🔓';
        icon.classList.toggle('unlocked', !locked);
    }

    function addBubble(parent, text, left, top) {
        const bubble = make('div', 'message', text);
        bubble.style.left = left;
        bubble.style.top = top;
        parent.appendChild(bubble);
        return bubble;
    }

    function ensureLogs(container) {
        const parent = container.parentElement || container;
        let logs = parent.querySelector('.demo-logs');
        if (!logs) {
            logs = make('div', 'demo-logs');
            parent.appendChild(logs);
        }
        logs.innerHTML = '';
        return logs;
    }

    function log(logs, message, status) {
        if (!logs) return;
        const line = make('div', 'log-line');
        if (status) line.appendChild(make('span', 'status-indicator status-' + status));
        line.appendChild(document.createTextNode(message));
        logs.appendChild(line);
        logs.scrollTop = logs.scrollHeight;
    }

    function resetDiagram(container) {
        container.innerHTML = '';
        container.style.display = 'block';
    }

    // ---------- 通用演示流程 ----------
    async function playLockFlow(container, token, options) {
        const {
            lockName,
            lockLeft = '40%',
            lockTop = '28%',
            scenario = 'normal'
        } = options;
        const logs = ensureLogs(container);
        if (!isActive(container, token)) return;

        resetDiagram(container);
        const app1 = addNode(container, '客户端 A', 'node node-1', '6%', '18%');
        const app2 = addNode(container, '客户端 B', 'node node-2', '6%', '58%');
        const lockNode = addNode(container, lockName, 'node node-3', '38%', '38%');
        const resource = addNode(container, '共享资源', 'resource', '68%', '36%');
        const lockIcon = addLockIcon(container, lockLeft, lockTop, true);
        setLock(lockIcon, false);
        [lockNode, resource].forEach((n) => n.style.opacity = '0.85');

        log(logs, `场景：${SCENARIO_NAMES[scenario] || scenario} · ${lockName}`);
        await sleep(350);
        if (!isActive(container, token)) return;

        // A 请求加锁
        const reqA = addBubble(container, '尝试获取锁…', '8%', '4%');
        log(logs, '客户端 A 请求获取锁');
        await sleep(700);
        if (!isActive(container, token)) return;
        setLock(lockIcon, true);
        reqA.textContent = '已持有锁';
        lockNode.style.opacity = '1';
        app1.style.boxShadow = '0 0 0 3px rgba(76, 175, 80, 0.45)';
        log(logs, '客户端 A 获取锁成功，开始访问共享资源', 'success');
        await sleep(700);
        if (!isActive(container, token)) return;

        if (scenario === 'high-concurrency' || scenario === 'normal') {
            const reqB = addBubble(container, '尝试获取锁…', '8%', '46%');
            log(logs, '客户端 B 请求获取锁，锁已被占用，进入等待/重试');
            await sleep(600);
            if (!isActive(container, token)) return;
            reqB.textContent = '等待释放…';
        }

        if (scenario === 'client-crash') {
            log(logs, '客户端 A 执行业务时突然崩溃，未能主动释放锁', 'error');
            app1.style.background = '#ffcdd2';
            await sleep(900);
            if (!isActive(container, token)) return;
            log(logs, '锁设置了过期时间（TTL），到期后自动释放，避免死锁', 'pending');
            await sleep(1100);
            if (!isActive(container, token)) return;
            setLock(lockIcon, false);
            log(logs, '租约到期，锁自动释放', 'success');
        } else if (scenario === 'network-delay') {
            log(logs, '网络抖动：客户端 A 的续期请求延迟，锁接近过期', 'pending');
            await sleep(900);
            if (!isActive(container, token)) return;
            log(logs, '看门狗/续期机制恢复，业务继续执行', 'success');
            await sleep(600);
            if (!isActive(container, token)) return;
            log(logs, '客户端 A 业务完成，释放锁', 'success');
            setLock(lockIcon, false);
        } else {
            await sleep(800);
            if (!isActive(container, token)) return;
            log(logs, '客户端 A 业务执行完成，释放锁', 'success');
            setLock(lockIcon, false);
            app1.style.boxShadow = '';
        }

        await sleep(500);
        if (!isActive(container, token)) return;

        // B 获取锁
        const bubbles = container.querySelectorAll('.message');
        bubbles.forEach((b) => b.remove());
        app2.style.boxShadow = '0 0 0 3px rgba(33, 150, 243, 0.45)';
        setLock(lockIcon, true);
        log(logs, '客户端 B 获取锁成功，访问共享资源', 'success');
        await sleep(900);
        if (!isActive(container, token)) return;
        setLock(lockIcon, false);
        app2.style.boxShadow = '';
        log(logs, '客户端 B 执行完成并释放锁，演示结束', 'success');
    }

    // ---------- 概述与场景演示 ----------
    async function runDistributedIntro() {
        const container = document.getElementById('distributed-system-diagram');
        if (!container) return;
        const token = nextToken(container);
        const logs = ensureLogs(container);
        resetDiagram(container);
        log(logs, '多个服务实例同时访问同一份共享资源');
        const apps = ['实例 A', '实例 B', '实例 C'].map((name, i) =>
            addNode(container, name, 'node node-' + (i % 3 + 1), '8%', (12 + i * 28) + '%')
        );
        const resource = addNode(container, '共享资源（库存 / 订单）', 'resource', '66%', '36%');
        await sleep(400);
        if (!isActive(container, token)) return;
        for (const app of apps) {
            if (!isActive(container, token)) return;
            addBubble(container, '并发请求', app.style.left, parseInt(app.style.top) + 20 + '%');
            app.style.transform = 'translateX(40px)';
            await sleep(500);
            app.style.transform = '';
        }
        resource.style.boxShadow = '0 0 0 3px rgba(244, 67, 54, 0.45)';
        log(logs, '若没有互斥控制，会出现超卖、重复处理等数据不一致问题', 'error');
        await sleep(700);
        if (!isActive(container, token)) return;
        addLockIcon(container, '52%', '24%', true);
        log(logs, '引入分布式锁后，同一时刻只有一个实例可以操作共享资源', 'success');
    }

    async function runScenarioDemo() {
        const container = document.getElementById('scenario-diagram');
        if (!container) return;
        const token = nextToken(container);
        const logs = ensureLogs(container);
        resetDiagram(container);
        log(logs, '秒杀场景：库存仅剩 1 件，3 个请求同时到达');
        const reqs = ['用户 A', '用户 B', '用户 C'].map((name, i) =>
            addNode(container, name, 'node node-' + (i % 3 + 1), '8%', (8 + i * 30) + '%')
        );
        addNode(container, '分布式锁', 'node node-3', '40%', '36%');
        addNode(container, '库存：1 件', 'resource', '68%', '36%');
        await sleep(400);
        if (!isActive(container, token)) return;
        for (let i = 0; i < reqs.length; i++) {
            if (!isActive(container, token)) return;
            reqs[i].style.boxShadow = '0 0 0 3px rgba(76, 175, 80, 0.45)';
            log(logs, `用户 ${String.fromCharCode(65 + i)} 获取到锁，校验库存…`);
            await sleep(550);
            if (!isActive(container, token)) return;
            if (i === 0) {
                log(logs, '用户 A 扣减库存成功（库存 1 → 0），释放锁', 'success');
            } else {
                log(logs, `用户 ${String.fromCharCode(65 + i)} 发现库存不足，下单失败，释放锁`, 'error');
            }
            reqs[i].style.boxShadow = '';
            await sleep(300);
        }
    }

    // ---------- 挑战演示 ----------
    async function runDeadlockDemo() {
        const container = document.getElementById('deadlock-diagram');
        if (!container) return;
        const token = nextToken(container);
        const logs = ensureLogs(container);
        resetDiagram(container);
        log(logs, '死锁演示：客户端持有锁后崩溃');
        const app = addNode(container, '客户端', 'node node-1', '8%', '36%');
        addNode(container, '锁', 'node node-3', '38%', '36%');
        addNode(container, '共享资源', 'resource', '68%', '34%');
        const lockIcon = addLockIcon(container, '48%', '24%', true);
        await sleep(500);
        if (!isActive(container, token)) return;
        app.style.background = '#ffcdd2';
        app.textContent = '客户端（崩溃）';
        log(logs, '客户端异常退出，未来得及释放锁', 'error');
        const timer = addBubble(container, 'TTL 倒计时：3s', '40%', '4%');
        for (let s = 3; s >= 1; s--) {
            if (!isActive(container, token)) return;
            timer.textContent = `TTL 倒计时：${s}s`;
            await sleep(700);
        }
        setLock(lockIcon, false);
        timer.textContent = '锁已过期释放';
        log(logs, '锁到达过期时间自动释放，其他客户端可继续获取锁', 'success');
    }

    async function runPerformanceDemo() {
        const container = document.getElementById('performance-diagram');
        if (!container) return;
        const token = nextToken(container);
        const logs = ensureLogs(container);
        resetDiagram(container);
        log(logs, '性能问题：高频锁操作带来的开销');
        addNode(container, '客户端', 'node node-1', '8%', '36%');
        addNode(container, 'Redis', 'node node-3', '38%', '36%');
        addNode(container, '共享资源', 'resource', '68%', '34%');
        for (let i = 1; i <= 6; i++) {
            if (!isActive(container, token)) return;
            const bubble = addBubble(container, `加锁/解锁 #${i}`, '20%', (6 + (i % 3) * 16) + '%');
            log(logs, `第 ${i} 次加锁 → 业务处理 → 释放锁（约 2 次网络往返）`);
            await sleep(360);
            if (!isActive(container, token)) return;
            bubble.remove();
        }
        log(logs, '优化思路：缩小锁粒度、减少锁持有时间、必要时引入本地锁 + 分段锁', 'success');
    }

    async function runReliabilityDemo() {
        const container = document.getElementById('reliability-diagram');
        if (!container) return;
        const token = nextToken(container);
        const logs = ensureLogs(container);
        resetDiagram(container);
        log(logs, '可靠性问题：主从切换导致锁丢失');
        addNode(container, '客户端', 'node node-1', '6%', '36%');
        addNode(container, 'Redis 主节点', 'node node-3', '34%', '14%');
        addNode(container, 'Redis 从节点', 'node node-3', '34%', '58%');
        addNode(container, '共享资源', 'resource', '70%', '34%');
        const lockIcon = addLockIcon(container, '44%', '8%', true);
        await sleep(500);
        if (!isActive(container, token)) return;
        log(logs, '客户端在主节点加锁成功，锁尚未同步到从节点', 'pending');
        await sleep(700);
        if (!isActive(container, token)) return;
        const master = container.querySelectorAll('.node-3')[0];
        master.style.background = '#ffcdd2';
        master.textContent = '主节点（宕机）';
        log(logs, '主节点宕机，从节点被提升为新主节点', 'error');
        await sleep(700);
        if (!isActive(container, token)) return;
        setLock(lockIcon, false);
        log(logs, '新主节点上没有锁记录，另一个客户端也能加锁 → 锁失效', 'error');
        await sleep(500);
        if (!isActive(container, token)) return;
        log(logs, '解决方案：Redlock 多数派写入、ZooKeeper 临时顺序节点、fencing token', 'success');
    }

    // ---------- 动态模拟区 ----------
    function initSimulation() {
        const view = document.getElementById('simulation-view');
        const logsEl = document.getElementById('simulation-logs');
        const lockSelect = document.getElementById('lock-select');
        const scenarioSelect = document.getElementById('scenario-select');
        const startBtn = document.getElementById('start-simulation');
        const resetBtn = document.getElementById('reset-simulation');
        if (!view || !logsEl || !lockSelect || !scenarioSelect || !startBtn || !resetBtn) return;

        const appendLog = (message, status) => {
            const line = make('div', 'log-line');
            if (status) line.appendChild(make('span', 'status-indicator status-' + status));
            line.appendChild(document.createTextNode(message));
            logsEl.appendChild(line);
            logsEl.scrollTop = logsEl.scrollHeight;
        };

        resetBtn.addEventListener('click', () => {
            nextToken(view);
            view.innerHTML = '';
            logsEl.innerHTML = '';
            appendLog(`已重置 · 当前策略：${LOCK_NAMES[lockSelect.value]} · 场景：${SCENARIO_NAMES[scenarioSelect.value]}`);
        });

        startBtn.addEventListener('click', async () => {
            const token = nextToken(view);
            const lockName = LOCK_NAMES[lockSelect.value] || lockSelect.value;
            const scenario = scenarioSelect.value;
            view.innerHTML = '';
            logsEl.innerHTML = '';
            appendLog(`开始模拟：${lockName} · ${SCENARIO_NAMES[scenario] || scenario}`, 'pending');

            view.style.display = 'block';
            const app1 = addNode(view, '客户端 A', 'node node-1', '6%', '16%');
            const app2 = addNode(view, '客户端 B', 'node node-2', '6%', '62%');
            addNode(view, lockName, 'node node-3', '38%', '38%');
            addNode(view, '共享资源', 'resource', '68%', '36%');
            const lockIcon = addLockIcon(view, '48%', '26%', true);
            setLock(lockIcon, false);

            await sleep(400);
            if (!isActive(view, token)) return;
            setLock(lockIcon, true);
            app1.style.boxShadow = '0 0 0 3px rgba(76, 175, 80, 0.45)';
            appendLog('客户端 A 获取锁成功，访问共享资源', 'success');
            await sleep(700);
            if (!isActive(view, token)) return;

            if (scenario === 'client-crash') {
                app1.textContent = '客户端 A（崩溃）';
                app1.style.background = '#ffcdd2';
                appendLog('客户端 A 崩溃，未释放锁；等待租约到期…', 'error');
                await sleep(1400);
                if (!isActive(view, token)) return;
                setLock(lockIcon, false);
                appendLog('租约到期，锁自动释放', 'pending');
            } else if (scenario === 'network-delay') {
                appendLog('网络延迟：客户端 A 续期延迟，看门狗继续维持锁', 'pending');
                await sleep(1200);
                if (!isActive(view, token)) return;
                appendLog('客户端 A 完成业务，正常释放锁', 'success');
                setLock(lockIcon, false);
            } else if (scenario === 'high-concurrency') {
                appendLog('客户端 B、C、D 同时竞争锁，其余请求进入重试/排队', 'pending');
                await sleep(900);
                if (!isActive(view, token)) return;
                appendLog('客户端 A 完成业务，释放锁；等待者继续竞争', 'success');
                setLock(lockIcon, false);
            } else {
                appendLog('客户端 B 请求加锁，进入等待', 'pending');
                await sleep(900);
                if (!isActive(view, token)) return;
                appendLog('客户端 A 完成业务，释放锁', 'success');
                setLock(lockIcon, false);
            }

            await sleep(450);
            if (!isActive(view, token)) return;
            app1.style.boxShadow = '';
            app2.style.boxShadow = '0 0 0 3px rgba(33, 150, 243, 0.45)';
            setLock(lockIcon, true);
            appendLog('客户端 B 获取锁成功，访问共享资源', 'success');
            await sleep(800);
            if (!isActive(view, token)) return;
            setLock(lockIcon, false);
            app2.style.boxShadow = '';
            appendLog('客户端 B 完成操作，释放锁；模拟结束', 'success');
        });
    }

    document.addEventListener('DOMContentLoaded', () => {
        const bindClick = (id, handler) => {
            const btn = document.getElementById(id);
            if (btn) btn.addEventListener('click', handler);
        };

        bindClick('distributed-system-demo-btn', runDistributedIntro);
        bindClick('scenario-demo-btn', runScenarioDemo);
        bindClick('deadlock-demo-btn', runDeadlockDemo);
        bindClick('performance-demo-btn', runPerformanceDemo);
        bindClick('reliability-demo-btn', runReliabilityDemo);

        document.querySelectorAll('.demo-button[data-demo]').forEach((button) => {
            const containerId = button.getAttribute('data-demo');
            const container = document.getElementById(containerId);
            if (!container) return;
            const nameMap = {
                'redis-lock-demo': 'Redis 分布式锁',
                'zookeeper-lock-demo': 'ZooKeeper 分布式锁',
                'database-lock-demo': '数据库分布式锁'
            };
            button.addEventListener('click', () => {
                const token = nextToken(container);
                playLockFlow(container, token, { lockName: nameMap[containerId] || '分布式锁' });
            });
        });

        initSimulation();
    });
})();
