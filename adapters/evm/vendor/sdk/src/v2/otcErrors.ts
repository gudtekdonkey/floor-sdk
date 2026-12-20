

export const OTC_ERROR_NAMES = ["OtcClosed", "OtcMode", "OtcDiscount", "OtcPriceZero", "OtcLockTooLong", "OtcMinFill", "OtcExpiry", "OtcExpired", "OtcFillSmall", "OtcFillBig", "OtcCostOverMax", "OtcNotDue", "OtcNotBuyer", "OtcNotSeller", "OtcZero", "OtcTradedNow", "OtcNotFound", "OtcExists"] as const;

export const OTC_POOL_ERROR_NAMES = ["OtcPoolNotFound", "OtcPoolExists", "OtcPoolNotOwner", "OtcPoolCap", "OtcPoolNoBook", "OtcPoolSpread", "OtcPoolPaused", "OtcPoolCash", "OtcPoolTokens", "OtcPoolMinOut", "OtcPoolWithdraw", "OtcPoolNoLot", "OtcPoolSplitShares"] as const;

export const OTC_QUOTE_ERROR_NAMES = ["OtcQuoteOff", "OtcQuotesFull", "OtcQuoteHasCash", "OtcQuoteUnlisted", "OtcQuoteNoBucket", "OtcQuoteAddClosed", "OtcQuoteTeam", "OtcQuoteExists", "OtcQuoteScreen", "OtcPoolQuotesOpen", "OtcQuoteNotFound"] as const;
