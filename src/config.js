// 配置
export const SYMBOLS = {
    us_etfs: ["SPY", "QQQ", "IWM", "DIA", "XLF", "XLK", "XLE", "XLV"],
    leveraged_etfs: ["TQQQ", "SOXL", "UPRO", "FAS", "TECL", "CURE", "NAIL", "WEBL"],
    inverse_etfs: ["SQQQ", "SOXS", "SPXU", "FAZ", "TECS"],
    us_stocks: ["AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "META", "TSLA", "JPM", "V", "JNJ"],
    china_concept: ["BABA", "PDD", "BIDU", "JD", "NIO", "LI"],
    all: ["SPY", "QQQ", "IWM", "DIA", "XLF", "XLK", "XLE", "XLV", "TQQQ", "SOXL", "UPRO", "FAS", "TECL", "CURE", "NAIL", "WEBL", "AAPL", "MSFT", "GOOGL", "AMZN", "NVDA", "META", "TSLA", "JPM", "V", "JNJ"],
};

export const CONFIG = {
    startDate: "2015-01-01",
    endDate: "2025-12-31",
    initialCapital: 100000,
    maxPositionPct: 0.10,
    maxTotalPositions: 10,
    commissionPct: 0.001,
    slippagePct: 0.001,
    targetAnnualReturn: 1.0,
    stopLossPct: 0.05,
    takeProfitPct: 0.10,
};
