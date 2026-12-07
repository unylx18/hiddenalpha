import {loadNativeGoldHistory,nativeGoldReadiness} from "../lib/trading/v2/gold-native-mid-shadow.ts";
const h=await loadNativeGoldHistory();
const status=nativeGoldReadiness(h,Date.now());
console.log(JSON.stringify(status));
if(!status.fresh)throw Error("Native history fetch stale");
