# 量化交易策略研究框架

> 一个完整的短线交易策略回测系统，用于研究"当日买入、次日卖出"策略的可行性。

## 目标

探索是否存在能够实现 **年化100%+收益** 的短线交易策略。

## 项目结构

```
├── src/
│   ├── main.js              # 主入口 - 基础回测
│   ├── main_full.js         # 综合分析版（推荐）
│   ├── config.js            # 配置（标的池、策略参数）
│   ├── data/
│   │   └── fetcher.js       # 数据获取（Yahoo API + 模拟数据）
│   ├── backtest/
│   │   └── engine.js        # 回测引擎
│   ├── strategies/
│   │   ├── momentum.js          # 动量策略
│   │   ├── meanReversion.js     # 均值回归策略
│   │   ├── overnight.js         # 隔夜效应策略
│   │   ├── gap.js               # 跳空缺口策略
│   │   ├── combo.js             # 组合策略
│   │   ├── leverageTrend.js     # 杠杆趋势策略
│   │   └── momentumRotation.js  # 动量轮动策略
│   ├── risk/
│   │   └── metrics.js       # 风险指标计算
│   └── utils/
│       ├── report.js            # 报告生成
│       └── optimizer.js         # 参数优化器
├── output/                  # 回测输出（CSV报告）
├── data_cache/              # 数据缓存
└── package.json
```

## 安装和运行

```bash
npm install

# 快速回测（2020-2024，ETF）
node src/main.js --quick

# 综合分析（包含所有标的和策略）
node src/main_full.js

# 指定标的
node src/main.js --symbols leveraged_etfs
```

## 策略说明

| 策略 | 逻辑 | 适合场景 |
|------|------|----------|
| 动量策略 | 买入强势股，跟随趋势 | 趋势明显的牛市 |
| 均值回归 | 超跌买入，等待反弹 | 震荡市 |
| 隔夜效应 | 尾盘买入，次日开盘卖出 | 任何市场（理论上） |
| 跳空缺口 | 跳空低开做多，等回补 | 恐慌性下跌后 |
| 组合策略 | 多信号共振入场 | 过滤假信号 |
| 杠杆趋势 | 杠杆ETF + 趋势跟踪 | 牛市，高波动 |
| 动量轮动 | 集中投资最强标的 | 分化明显的市场 |

## 回测结果

### 综合结论（2018-2025模拟数据）

| 排名 | 策略 | 年化收益 | 最大回撤 | 夏普比率 |
|------|------|----------|----------|----------|
| 1 | 买入持有 NVDA | 71.3% | 0%* | N/A |
| 2 | 杠杆趋势 MA20/RSI50-75 | 8.3% | -11.3% | 1.04 |
| 3 | 杠杆趋势 MA20/RSI45-75 | 8.0% | -12.0% | 1.01 |
| 4 | 杠杆趋势 MA20/RSI40-75 | 8.0% | -12.4% | 0.99 |

*买入持有无交易所以回撤为0，但实际价格波动远大于此。

### 核心发现

1. **没有任何短线策略接近100%年化**
2. 最佳交易策略（杠杆趋势）年化约8-9%，夏普约1.0
3. 买入持有高增长标的在某些周期远超交易策略
4. 隔夜效应策略在回测中表现极差（高频交易成本吞噬利润）

## 输出文件

运行后在 `output/` 目录生成：

- `equity_curve.csv` - 资金曲线（可用Excel打开）
- `trades.csv` - 每笔交易记录
- `analysis.txt` - 文字分析报告

## 扩展

### 接入真实数据

当前环境无法访问 Yahoo Finance API。在可用的环境中：

```bash
# 确保网络可达 query1.finance.yahoo.com
node src/main.js
```

如果API可用，数据将自动从Yahoo下载并缓存到 `data_cache/`。

### 添加自定义策略

在 `src/strategies/` 下创建新文件：

```javascript
export class MyStrategy {
    get name() { return "my_strategy"; }
    get description() { return "策略描述"; }

    getSignalFn() {
        return (symbol, data, date, index) => {
            // 返回 true 表示买入信号
            return condition;
        };
    }

    getExitFn() {
        return (symbol, data, date, index, trade) => {
            // 返回 true 表示平仓
            return condition;
        };
    }
}
```

然后在 `src/strategies/index.js` 中注册。

### 参数优化

修改 `src/utils/optimizer.js` 中的参数范围，运行优化扫描。

## 风险提示

> **年化100%收益意味着10万10年变1亿，20年变1000亿。这在现实中几乎不可能持续实现。**
>
> - 巴菲特长期年化约 20%
> - 文艺复兴大奖章基金约 40%（费前），但容量极小
> - 标普500长期年化约 10%
>
> **不要相信任何承诺保证高收益的人或系统。**

## License

MIT
