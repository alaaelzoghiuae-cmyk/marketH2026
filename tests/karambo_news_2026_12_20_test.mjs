// Karambo news relevance/freshness — regression for 2026-12-20:
// Asharq diplomacy headline «رئيس الإمارات ورئيس وزراء إسرائيل يبحثان هاتفياً
// العلاقات الثنائية» topped the phone-news feed because «هاتفياً» contains «هاتف».
import assert from 'node:assert';
import { parseRssToNews, isNewsTitleRelevant, isNewsFresh, NEWS_MAX_AGE_MS } from '../api/karambo-live.js';

const asharq = { id: 'asharq', name: 'الشرق للأخبار', filter: true, titleFilter: true, max: 8 };
const tech = { id: 'arabhardware', name: 'عرب هاردوير', filter: true };

// The exact reported headline is rejected everywhere
const politics = 'رئيس الإمارات ورئيس وزراء إسرائيل يبحثان هاتفياً العلاقات الثنائية';
assert.equal(isNewsTitleRelevant(politics, asharq), false);
assert.equal(isNewsTitleRelevant(politics, tech), false);
assert.equal(isNewsTitleRelevant(politics), false);
// «هاتفياً/مكالمة هاتفية» alone is not a phone story
assert.equal(isNewsTitleRelevant('اتصال هاتفياً بين الوزيرين لبحث التعاون', asharq), false);
// Firehose feed: generic terms in title are not enough
assert.equal(isNewsTitleRelevant('أسعار الشحن ترتفع في المنطقة', asharq), false);
assert.equal(isNewsTitleRelevant('بطارية جديدة بتقنية متقدمة', asharq), false);
// Firehose feed: real phone stories pass
assert.equal(isNewsTitleRelevant('سامسونج تطلق هاتف Galaxy S27 الجديد', asharq), true);
assert.equal(isNewsTitleRelevant('آيفون 18 يحصل على تحديث iOS جديد', asharq), true);
assert.equal(isNewsTitleRelevant('شاومي تكشف موبايل Redmi جديد', asharq), true);
// Politics words rescued only by a clear phone subject
assert.equal(isNewsTitleRelevant('الحكومة تحظر آيفون في المدارس', tech), true);
// PC/gaming off-topic titles rejected even from tech feeds
assert.equal(isNewsTitleRelevant('PowerColor تكشف كارت شاشة RX 9070 XT', tech), false);
assert.equal(isNewsTitleRelevant('مراجعة المبرد الهوائي Sudokoo SK700V', tech), false);
assert.equal(isNewsTitleRelevant('مايكروسوفت تحذر من خلل في تحديث ويندوز 11', tech), false);
assert.equal(isNewsTitleRelevant('كيوكسيا تكشف أقراص تخزين بسرعات عالية', tech), false);
assert.equal(isNewsTitleRelevant('كاميرا مراقبة ذكية جديدة من Reolink', tech), false);
// Normal phone titles from tech feeds pass
assert.equal(isNewsTitleRelevant('ثلاث ترقيات رئيسية في هاتف Huawei Nova Wide المنتظر', tech), true);
assert.equal(isNewsTitleRelevant('تحديث جديد لهواتف Galaxy S25', tech), true);

// Freshness window
const now = Date.parse('2026-12-20T05:00:00Z');
assert.equal(isNewsFresh(now - 3600e3, now), true);
assert.equal(isNewsFresh(now - NEWS_MAX_AGE_MS - 1, now), false);
assert.equal(isNewsFresh(now + 2 * 24 * 3600e3, now), false);
assert.equal(isNewsFresh(0, now), true);

// End-to-end RSS parse: politics + stale dropped, phone kept, full ISO date
const rss = `<rss><channel>
<item><title>${politics}</title><link>https://asharq.com/politics/1</link><pubDate>${new Date(now - 3600e3).toUTCString()}</pubDate><description>خبر سياسي طويل عن العلاقات الثنائية بين البلدين والتعاون المشترك في ملفات عديدة.</description></item>
<item><title>سامسونج تطلق هاتف Galaxy جديد ببطارية ضخمة</title><link>https://asharq.com/tech/2</link><pubDate>${new Date(now - 2 * 3600e3).toUTCString()}</pubDate><description>أطلقت سامسونج هاتف Galaxy الجديد ببطارية كبيرة وشاشة ساطعة وكاميرا محسنة للمستخدمين.</description></item>
<item><title>شاومي تطلق موبايل Redmi قديم</title><link>https://asharq.com/tech/3</link><pubDate>${new Date(now - 30 * 24 * 3600e3).toUTCString()}</pubDate><description>خبر قديم عن موبايل شاومي من شهر مضى لا يجب أن يظهر كخبر حديث أبداً.</description></item>
</channel></rss>`;
// parseRssToNews freshness uses real now; shift fixture dates relative to it
const rssNow = rss.replaceAll(new Date(now - 3600e3).toUTCString(), new Date(Date.now() - 3600e3).toUTCString())
  .replaceAll(new Date(now - 2 * 3600e3).toUTCString(), new Date(Date.now() - 2 * 3600e3).toUTCString())
  .replaceAll(new Date(now - 30 * 24 * 3600e3).toUTCString(), new Date(Date.now() - 30 * 24 * 3600e3).toUTCString());
const arts = parseRssToNews(rssNow, asharq);
assert.equal(arts.length, 1, `expected only the fresh phone item, got ${arts.map(a => a.title)}`);
assert.match(arts[0].title, /Galaxy/);
assert.match(arts[0].date, /T\d{2}:\d{2}/, 'date keeps full ISO time, not a bare day');
assert.ok(arts[0].ts > 0);

console.log('karambo news relevance/freshness tests passed');
