// Store/catalog views — lazy-loaded chunk (chunk-catalog). Extracted from
// Storefront.jsx so the home shell (header/nav/home/footer) ships in the
// initial bundle while the catalog, VIP route, cart drawer and filter
// sheet download only when the visitor opens them.
import React from 'react';
import { Search, ShoppingCart, Plus, Minus, ChevronDown, X, Filter, Sparkles, Award } from 'lucide-react';
import { normalizePartCategory, stripOrPrefix } from '../lib/catalogUtils.js';
import { DEFAULT_HOME_SHORTCUT_ICONS, PART_IMAGES, SHORTCUT_ICON_PRESETS } from '../data/constants.jsx';

export function renderStorefront(ctx) {
  const { calculatePartPrice, cartSummary, catalogHasMore, loadNextCatalogWave, changeCols, currentGroup, favoritePartIds, fetchSparePartsSliceOnDemand, filteredParts, isCategoryHidden, isPartCashbackEnabled, mobileCols, mobileFiltersExpanded, partPassesStoreFilters, productsGridAnchorRef, publicBrands, publicModels, publicPartCountByModelIdMap, publicParts, renderProductCard, renderSourcingBanner, renderStickyCartBar, searchQuery, selectedBrand, selectedCategory, selectedModelId, setMobileFiltersExpanded, setSearchQuery, setSelectedBrand, setSelectedCategory, setSelectedModelId, setStoreExtraEightShown, setStorePage, setStorePriceRangeFilter, setStoreSortBy, setStoreStockFilter, siteSettings, storeExtraEightShown, storeGridTopRef, storePage, storePriceRangeFilter, storeSortBy, storeStockFilter } = ctx;
    const catCounts = {};
    publicParts.filter(p => partPassesStoreFilters(p, true)).forEach(p => {
      const normCat = normalizePartCategory(p.category, p.name);
      if (normCat && !isCategoryHidden(normCat) && !isCategoryHidden(p.category)) {
        catCounts[normCat] = (catCounts[normCat] || 0) + 1;
      }
    });
    (Array.isArray(siteSettings.customCategories) ? siteSettings.customCategories : []).forEach(cc => {
      const cleanC = String(cc || '').trim();
      if (cleanC && !isCategoryHidden(cleanC) && catCounts[cleanC] === undefined) {
        catCounts[cleanC] = 0;
      }
    });
    const facetTotal = Object.values(catCounts).reduce((a, b) => a + b, 0);
    const dynamicCategories = ['ALL', ...Object.keys(catCounts)];
    if (selectedCategory !== 'ALL' && !dynamicCategories.includes(selectedCategory) && !isCategoryHidden(selectedCategory)) {
      dynamicCategories.push(selectedCategory);
    }

    const modelsForSelectedBrand = publicModels.filter(m => (selectedBrand === 'ALL' || m.brand === selectedBrand) && (publicPartCountByModelIdMap.get(String(m.id)) || 0) > 0);
    const hasActiveFilters =
      selectedBrand !== 'ALL' || selectedModelId !== 'ALL' || selectedCategory !== 'ALL' || searchQuery.trim() !== '' || storeStockFilter !== 'ALL';
    const clearAllStoreFilters = () => {
      setSelectedBrand('ALL');
      setSelectedModelId('ALL');
      setSelectedCategory('ALL');
      setSearchQuery('');
      setStoreStockFilter('ALL');
      setStorePriceRangeFilter('ALL');
    };

    const FIRST_PAGE_INITIAL = Number(siteSettings.storeFirstPageLimit) || 18;
    const LOAD_MORE_STEP = 8;
    const FIRST_PAGE_MAX = FIRST_PAGE_INITIAL + LOAD_MORE_STEP;
    const NEXT_PAGE_SIZE = 8;

    const budgetFilteredParts = filteredParts.filter(p => {
      if (storePriceRangeFilter === 'ALL') return true;
      if (storePriceRangeFilter === 'CASHBACK_ONLY') return isPartCashbackEnabled(p);
      const egp = calculatePartPrice(p, currentGroup).baseEgpPrice;
      if (storePriceRangeFilter === 'UNDER_300') return egp < 300;
      if (storePriceRangeFilter === '300_800') return egp >= 300 && egp <= 800;
      if (storePriceRangeFilter === 'OVER_800') return egp > 800;
      return true;
    });
    const totalItems = budgetFilteredParts.length;
    const totalPages = totalItems <= FIRST_PAGE_MAX
      ? 1
      : 1 + Math.ceil((totalItems - FIRST_PAGE_MAX) / NEXT_PAGE_SIZE);

    const safePage = Math.min(Math.max(1, storePage), totalPages);
    let visibleParts = [];
    let rangeStart = 0;
    let rangeEnd = 0;

    if (safePage === 1) {
      const limitOnPage1 = storeExtraEightShown ? FIRST_PAGE_MAX : FIRST_PAGE_INITIAL;
      visibleParts = budgetFilteredParts.slice(0, limitOnPage1);
      rangeStart = totalItems > 0 ? 1 : 0;
      rangeEnd = visibleParts.length;
    } else {
      rangeStart = FIRST_PAGE_MAX + (safePage - 2) * NEXT_PAGE_SIZE + 1;
      rangeEnd = Math.min(totalItems, rangeStart + NEXT_PAGE_SIZE - 1);
      visibleParts = budgetFilteredParts.slice(rangeStart - 1, rangeEnd);
    }

    const canShowMoreEightOnPage1 = safePage === 1 && !storeExtraEightShown && totalItems > FIRST_PAGE_INITIAL;
    const showPageNavigator = (storeExtraEightShown && totalItems > FIRST_PAGE_INITIAL) || safePage > 1;

    return (
      <div className="elz-catalog max-w-[1380px] mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 w-full max-w-[100vw] overflow-x-hidden min-w-0">
        {/* Editorial page header: breadcrumb + large title + result count */}
        {(() => {
          const mdl = selectedModelId !== 'ALL' ? publicModels.find(m => String(m.id) === String(selectedModelId)) : null;
          const crumbs = [];
          if (selectedBrand !== 'ALL') crumbs.push(String(selectedBrand).replace(/^OR\s*-\s*/i, ''));
          if (mdl) crumbs.push(mdl.name);
          if (selectedCategory !== 'ALL') crumbs.push(selectedCategory);
          const modeTitle = { FAVORITES: 'قائمة منتجاتك المفضلة', DISCOUNTS: 'العروض والخصومات', BEST_SELLERS: 'الأكثر مبيعاً وطلباً', IN_STOCK: 'متاح في المخزن فوراً' }[storeStockFilter];
          const title = searchQuery.trim() ? ('نتائج البحث: ' + searchQuery.trim()) : (crumbs.length ? crumbs[crumbs.length - 1] : (modeTitle || 'كل المنتجات'));
          return (
            <header className="pt-2 pb-2">
              <nav aria-label="breadcrumb" className="flex items-center flex-wrap gap-1.5 text-[13px] text-muted mb-3">
                <button type="button" onClick={() => ctx.setClientTab('home')} className="elz-link">الرئيسية</button>
                <span aria-hidden="true">›</span>
                <button type="button" onClick={() => { clearAllStoreFilters(); }} className={crumbs.length || modeTitle ? 'elz-link' : 'text-fg'}>المتجر</button>
                {crumbs.map((c, i) => (<React.Fragment key={c + i}><span aria-hidden="true">›</span><span className={i === crumbs.length - 1 ? 'text-fg' : ''}>{c}</span></React.Fragment>))}
              </nav>
              <h1 className="elz-display text-fg">{title}</h1>
              <p className="text-[15px] sm:text-[17px] text-muted mt-2">{budgetFilteredParts.length.toLocaleString()} منتج {hasActiveFilters ? 'مطابق للفلاتر المختارة' : 'متاح للطلب بضمان وشحن لكل المحافظات'}</p>
            </header>
          );
        })()}
        {siteSettings.showSearchSourcing !== false && renderSourcingBanner()}

        {/* VVIP Quick Mode Pills (كل المنتجات / الأكثر مبيعاً / العروض والخصومات / المفضلة / المتاح في المخزن) */}
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: 'ALL', label: `كل المنتجات (${publicParts.length})` },
            { id: 'BEST_SELLERS', label: 'الأكثر مبيعاً' },
            { id: 'DISCOUNTS', label: '🏷️ العروض والخصومات' },
            { id: 'FAVORITES', label: `❤️ المفضلة (${favoritePartIds.length})` },
            { id: 'IN_STOCK', label: '✅ متاح في المخزن فوراً' }
          ].map(tab => (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                setStoreStockFilter(tab.id);
                setStorePage(1);
              }}
              className={`shrink-0 px-4 py-2 rounded-full text-[13px] font-medium transition ${
                storeStockFilter === tab.id
                  ? 'bg-fg text-bg'
                  : 'bg-surface text-fg hover:bg-surface2'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Compact Search & 1-Tap Quick Shortcuts Bar (Mobile-Friendly!) */}
        <div className="bg-surface rounded-[28px] p-4 sm:p-6 text-fg space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm sm:text-lg font-black text-fg truncate">
              {storeStockFilter === 'FAVORITES'
                ? '❤️ قائمة منتجاتك المفضلة'
                : storeStockFilter === 'DISCOUNTS'
                ? 'أقوى العروض والخصومات الحصرية'
                : storeStockFilter === 'BEST_SELLERS'
                ? '⭐ المنتجات الأكثر مبيعاً وطلباً'
                : 'ابحث وفلتر المنتجات بسرعة'}
            </h2>
            <div className="flex items-center gap-1.5 shrink-0">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllStoreFilters}
                  className="px-2.5 py-1 rounded-full bg-rose-500/10 hover:bg-rose-600 text-rose-500 hover:text-white border border-rose-500/30 text-[11px] font-extrabold transition"
                >
                  × مسح الفلاتر
                </button>
              )}
              <button
                type="button"
                onClick={() => setMobileFiltersExpanded(prev => !prev)}
                className={`sm:hidden px-2.5 py-1 rounded-full border text-[11px] font-extrabold flex items-center gap-1 transition ${
                  mobileFiltersExpanded
                    ? 'bg-[#0071E3] text-white border-[#0071E3]'
                    : 'bg-surface2 text-fg border-line'
                }`}
              >
                <Filter className="w-3 h-3" />
                <span>{mobileFiltersExpanded ? 'إخفاء الفلاتر' : 'فلاتر متقدمة'}</span>
              </button>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-muted absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="ابحث باسم المنتج، الموديل، أو الكود..."
                className="w-full pe-9 ps-12 py-2 sm:py-2.5 rounded-full bg-bg text-fg placeholder:text-muted border border-line text-xs sm:text-sm font-bold focus:outline-none focus:border-[#0071E3]"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full bg-surface2 hover:bg-line text-fg text-xs font-bold"
                  title="مسح"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => {
                const t = productsGridAnchorRef.current || storeGridTopRef.current;
                if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              className="px-4 sm:px-6 py-2 sm:py-2.5 rounded-full bg-[#0071E3] hover:bg-[#0077ED] text-white font-extrabold text-xs sm:text-sm shadow shadow-blue-600/20 transition shrink-0"
            >
              بحث
            </button>
          </div>

          {/* 1-Tap Category Icon Shortcuts (Dashboard-Controlled) */}
          {(() => {
            const allSc = (Array.isArray(siteSettings.homeShortcutIcons) && siteSettings.homeShortcutIcons.length > 0
              ? siteSettings.homeShortcutIcons
              : DEFAULT_HOME_SHORTCUT_ICONS
            ).filter(sc => sc && sc.visible !== false && sc.showInSearch !== false && sc.category && sc.category !== 'ALL');
            if (allSc.length === 0) return null;
            return (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-0.5">
                <button
                  type="button"
                  onClick={() => { setSelectedCategory('ALL'); setStorePage(1); }}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold border transition ${
                    selectedCategory === 'ALL'
                      ? 'bg-[#0071E3] text-white border-[#0071E3]'
                      : 'bg-surface2 text-fg border-line hover:border-[#0071E3]'
                  }`}
                >
                  الكل
                </button>
                {allSc.map((sc, idx) => {
                  const normC = normalizePartCategory(sc.category);
                  const isAct = normalizePartCategory(selectedCategory) === normC;
                  const presetObj = SHORTCUT_ICON_PRESETS[sc.preset] || SHORTCUT_ICON_PRESETS.phone;
                  return (
                    <button
                      key={`srch_cat_${sc.id || idx}`}
                      type="button"
                      onClick={() => {
                        setSelectedCategory(isAct ? 'ALL' : normC);
                        setStorePage(1);
                      }}
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[11px] font-extrabold border flex items-center gap-1.5 transition ${
                        isAct
                          ? 'bg-[#0071E3] text-white border-[#0071E3] shadow-sm'
                          : 'bg-surface2 text-fg border-line hover:border-[#0071E3]'
                      }`}
                    >
                      <span className="w-4 h-4 flex items-center justify-center [&>svg]:w-full [&>svg]:h-full shrink-0">
                        {sc.mode === 'image' && sc.image
                          ? <img src={sc.image} alt="" className="w-4 h-4 object-contain rounded" />
                          : (presetObj.svg || (typeof presetObj.render === 'function' ? presetObj.render() : null))}
                      </span>
                      <span className="whitespace-nowrap">{sc.label}</span>
                    </button>
                  );
                })}
              </div>
            );
          })()}

          {/* 1-Tap Brand Shortcuts (Dashboard-Controlled) */}
          {(() => {
            const searchBrands = Array.isArray(siteSettings.searchShortcutBrands) && siteSettings.searchShortcutBrands.length > 0
              ? siteSettings.searchShortcutBrands.filter(b => publicBrands.includes(b))
              : publicBrands.slice(0, 12);
            if (searchBrands.length === 0) return null;
            return (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                <span className="text-[10px] font-extrabold text-muted shrink-0">البراند:</span>
                <button
                  type="button"
                  onClick={() => { setSelectedBrand('ALL'); setSelectedModelId('ALL'); setStorePage(1); }}
                  className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-extrabold border transition ${
                    selectedBrand === 'ALL'
                      ? 'bg-emerald-600 text-white border-emerald-600'
                      : 'bg-bg text-fg border-line hover:border-emerald-500'
                  }`}
                >
                  كل البراندات
                </button>
                {searchBrands.map(br => {
                  const isAct = selectedBrand === br;
                  const cleanBr = String(br).replace(/^OR\s*-\s*/i, '').trim();
                  return (
                    <button
                      key={`srch_br_${br}`}
                      type="button"
                      onClick={() => {
                        const nextBr = isAct ? 'ALL' : br;
                        setSelectedBrand(nextBr);
                        setSelectedModelId('ALL');
                        setStorePage(1);
                        if (nextBr !== 'ALL') fetchSparePartsSliceOnDemand({ brand: nextBr, limit: 250 });
                      }}
                      className={`shrink-0 px-2.5 py-1 rounded-full text-[10px] sm:text-[11px] font-extrabold border transition whitespace-nowrap ${
                        isAct
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                          : 'bg-bg text-fg border-line hover:border-emerald-500'
                      }`}
                    >
                      {cleanBr}
                    </button>
                  );
                })}
              </div>
            );
          })()}
        </div>

        {/* Collapsible Advanced Filter Bar on Mobile (Always Open on Desktop) */}
        <div ref={storeGridTopRef} className={`${mobileFiltersExpanded ? 'block' : 'hidden sm:block'} bg-surface rounded-2xl sm:rounded-3xl p-3 sm:p-5 border border-line shadow-sm space-y-3`}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.65rem' }}>
            {/* 1. البراند */}
            <div>
              <label className="block text-xs font-extrabold text-muted mb-1.5">1. البراند (الماركة):</label>
              <div className="relative">
                <select
                  value={selectedBrand}
                  onChange={e => {
                    const nextBr = e.target.value;
                    setSelectedBrand(nextBr);
                    setSelectedModelId('ALL');
                    setSelectedCategory('ALL');
                    if (nextBr !== 'ALL') {
                      fetchSparePartsSliceOnDemand({ brand: nextBr, limit: 250 });
                    }
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-line bg-bg text-fg font-extrabold text-xs appearance-none pe-3 ps-8 focus:outline-none focus:border-[#0071E3]"
                >
                  <option value="ALL">كل البراندات</option>
                  {publicBrands.map(br => (
                    <option key={br} value={br}>
                      {br}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* 2. الجهاز (الموديل) */}
            <div>
              <label className="block text-xs font-extrabold text-muted mb-1.5">2. الجهاز (الموديل):</label>
              <div className="relative">
                <select
                  value={selectedModelId}
                  onChange={e => {
                    const nextMid = e.target.value;
                    setSelectedModelId(nextMid);
                    setSelectedCategory('ALL');
                    if (nextMid !== 'ALL') {
                      fetchSparePartsSliceOnDemand({ modelId: nextMid, limit: 200 });
                    }
                  }}
                  className="w-full px-3 py-2.5 rounded-xl border border-line bg-bg text-fg font-extrabold text-xs appearance-none pe-3 ps-8 focus:outline-none focus:border-[#0071E3]"
                >
                  <option value="ALL">
                    {selectedBrand === 'ALL'
                      ? 'اختر الموديل المناسب — كل الأجهزة'
                      : `اختر الموديل المناسب — أجهزة ${selectedBrand}`}
                  </option>
                  {modelsForSelectedBrand.map(mdl => (
                    <option key={mdl.id} value={mdl.id}>
                      {mdl.name}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* 3. التصنيف */}
            <div>
              <label className="block text-xs font-extrabold text-muted mb-1.5">3. التصنيف:</label>
              <div className="relative">
                <select
                  value={selectedCategory}
                  onChange={e => setSelectedCategory(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-line bg-bg text-fg font-extrabold text-xs appearance-none pe-3 ps-8 focus:outline-none focus:border-[#0071E3]"
                >
                  <option value="ALL">كل التصنيفات</option>
                  {dynamicCategories.filter(c => c !== 'ALL').map(cat => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
                <ChevronDown className="w-4 h-4 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>

            {/* 4. ترتيب حسب */}
            <div>
              <label className="block text-xs font-extrabold text-muted mb-1.5">4. ترتيب حسب:</label>
              <div className="relative">
                <select
                  value={storeSortBy}
                  onChange={e => setStoreSortBy(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl border border-line bg-bg text-fg font-extrabold text-xs appearance-none pe-3 ps-8 focus:outline-none focus:border-[#0071E3]"
                >
                  <option value="date_desc">الأحدث أولاً</option>
                  <option value="best_selling">الأكثر مبيعاً</option>
                  <option value="price_asc">السعر: من الأقل للأعلى</option>
                  <option value="price_desc">السعر: من الأعلى للأقل</option>
                  <option value="stock_desc">الكمية: الأكثر توفراً</option>
                  <option value="stock_asc">الكمية: الأقل توفراً</option>
                  <option value="name_asc">الاسم: (أ - ي)</option>
                  <option value="name_desc">الاسم: (ي - أ)</option>
                </select>
                <ChevronDown className="w-4 h-4 text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              </div>
            </div>
          </div>

          {/* Quick Customer Budget & Cashback Filter Pills */}
          <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-line/60 text-[11px] font-extrabold">
            <span className="text-muted ms-1">فلتر سريع بالسعر:</span>
            {[
              ['ALL', 'كل الأسعار'],
              ['UNDER_300', 'أقل من 300 ج.م'],
              ['300_800', '300 – 800 ج.م'],
              ['OVER_800', 'أعلى من 800 ج.م'],
              ['CASHBACK_ONLY', '💰 منتجات بكاش باك']
            ].map(([rk, rLbl]) => (
              <button
                key={rk}
                type="button"
                onClick={() => setStorePriceRangeFilter(rk)}
                className={`px-3 py-1 rounded-full border transition ${
                  storePriceRangeFilter === rk
                    ? 'bg-[#0071E3] text-white border-[#0071E3]'
                    : 'bg-surface2 text-fg border-line hover:border-[#0071E3]'
                }`}
              >
                {rLbl}
              </button>
            ))}
          </div>

          {/* Results Summary + Mobile View Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-line text-xs">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-muted font-bold">
                النتائج: <span className="text-accent-text font-extrabold">{totalItems}</span>
                {totalItems > 0 && (
                  <span className="text-muted me-1">
                    (عرض {rangeStart} – {rangeEnd})
                  </span>
                )}
              </span>
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={clearAllStoreFilters}
                  className="px-3 py-1 rounded-full bg-surface2 hover:bg-line text-fg border border-line font-extrabold text-[11px]"
                >
                  × مسح الفلاتر
                </button>
              )}
            </div>

            <div className="sm:hidden flex items-center bg-surface2 rounded-full p-1 border border-line gap-1">
              <button
                type="button"
                onClick={() => changeCols(1)}
                className={`px-3 py-1 rounded-full text-[11px] font-extrabold transition flex items-center gap-1 ${
                  mobileCols === 1 ? 'bg-[#0071E3] text-white' : 'text-muted'
                }`}
              >
                <span>☰</span>
                <span>كبير</span>
              </button>
              <button
                type="button"
                onClick={() => changeCols(2)}
                className={`px-3 py-1 rounded-full text-[11px] font-extrabold transition flex items-center gap-1 ${
                  mobileCols === 2 ? 'bg-[#0071E3] text-white' : 'text-muted'
                }`}
              >
                <span>▦</span>
                <span>مربعات</span>
              </button>
            </div>
          </div>
        </div>

        {/* Direct Scroll Target: Always-Visible Anchor at Start of Products Grid (Mobile & Desktop!) */}
        <div ref={productsGridAnchorRef} className="scroll-mt-28" />
        <div className="flex items-center justify-between gap-2 sm:hidden px-1">
          <span className="text-xs text-muted font-bold">
            المنتجات: <span className="text-accent-text font-black">{totalItems}</span>
            {selectedCategory !== 'ALL' && <span className="me-1.5 text-[11px] text-[#0066CC] font-extrabold">• {selectedCategory}</span>}
            {selectedBrand !== 'ALL' && <span className="me-1.5 text-[11px] text-emerald-500 font-extrabold">• {String(selectedBrand).replace(/^OR\s*-\s*/i, '')}</span>}
          </span>
          <div className="flex items-center bg-surface2 rounded-full p-0.5 border border-line gap-0.5">
            <button type="button" onClick={() => changeCols(1)} className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${mobileCols === 1 ? 'bg-[#0071E3] text-white' : 'text-muted'}`}>☰</button>
            <button type="button" onClick={() => changeCols(2)} className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${mobileCols === 2 ? 'bg-[#0071E3] text-white' : 'text-muted'}`}>▦</button>
          </div>
        </div>

        {/* Product Grid (4 Columns on Desktop matching Reference Mockups!) */}
        {totalItems === 0 ? (
          <div className="bg-surface rounded-3xl p-12 text-center border border-line space-y-3">
            <Search className="w-12 h-12 text-[#0066CC] mx-auto" />
            <h3 className="text-base font-black text-fg">
              {storeStockFilter === 'FAVORITES'
                ? 'قائمة المفضلة فارغة حالياً — اضغط على رمز القلب ❤️ على أي منتج لحفظه هنا'
                : 'لا توجد منتجات مطابقة لبحثك حالياً'}
            </h3>
            <button
              onClick={clearAllStoreFilters}
              className="px-6 py-2.5 rounded-full bg-[#0071E3] text-white text-xs font-extrabold shadow-md shadow-blue-600/25"
            >
              عرض كل المنتجات
            </button>
          </div>
        ) : (
          <div className="space-y-6 pb-6">
            <div className={`grid ${mobileCols === 2 ? 'grid-cols-2 hm-grid2 gap-3' : 'grid-cols-1 gap-5'} sm:grid-cols-2 lg:grid-cols-4 sm:gap-5`}>
              {visibleParts.map((part, idx) => renderProductCard(part, idx))}
            </div>

            {canShowMoreEightOnPage1 && (
              <div className="flex justify-center py-4">
                <button
                  type="button"
                  onClick={() => setStoreExtraEightShown(true)}
                  className="px-7 py-3 rounded-full bg-[#0071E3] hover:bg-[#0077ED] text-white text-xs sm:text-sm font-extrabold shadow-lg shadow-blue-600/25 transition flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>إظهار المزيد (+{Math.min(LOAD_MORE_STEP, totalItems - FIRST_PAGE_INITIAL)} منتجات)</span>
                </button>
              </div>
            )}

            {showPageNavigator && totalPages > 1 && (
              <div className="bg-surface rounded-3xl p-4 border border-line flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs font-bold text-muted">
                  صفحة <span className="font-extrabold text-accent-text">{safePage}</span> من <span className="font-extrabold text-fg">{totalPages}</span>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setStorePage(p => Math.max(1, p - 1))}
                    className="px-4 py-2 rounded-full border border-line bg-surface2 hover:border-[#0071E3] text-fg text-xs font-extrabold disabled:opacity-35"
                  >
                    السابق
                  </button>

                  {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                    .filter(p => p === 1 || p === totalPages || Math.abs(p - safePage) <= 2)
                    .map((p, idx, arr) => (
                      <React.Fragment key={p}>
                        {idx > 0 && arr[idx - 1] !== p - 1 && (
                          <span className="px-1 text-muted font-bold">...</span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setStorePage(p);
                            setStoreExtraEightShown(true);
                          }}
                          className={`w-9 h-9 rounded-full text-xs font-extrabold transition ${
                            safePage === p
                              ? 'bg-[#0071E3] text-white shadow'
                              : 'bg-surface border border-line text-fg hover:border-[#0071E3]'
                          }`}
                        >
                          {p}
                        </button>
                      </React.Fragment>
                    ))}

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => {
                      setStoreExtraEightShown(true);
                      setStorePage(p => Math.min(totalPages, p + 1));
                    }}
                    className="px-5 py-2 rounded-full bg-[#0071E3] text-white text-xs font-extrabold disabled:opacity-35 transition"
                  >
                    الصفحة التالية ←
                  </button>
                </div>
              </div>
            )}

            {!hasActiveFilters && catalogHasMore && safePage >= totalPages && (
              <div id="catalog-wave-more" className="flex justify-center py-2">
                <button
                  type="button"
                  onClick={() => loadNextCatalogWave()}
                  className="px-7 py-3 rounded-full bg-surface border border-line hover:border-[#0071E3] text-fg text-xs sm:text-sm font-extrabold transition flex items-center gap-2"
                >
                  <Plus className="w-4 h-4" />
                  <span>عرض المزيد من منتجات المتجر</span>
                </button>
              </div>
            )}
          </div>
        )}

        {cartSummary.totalQty > 0 && renderStickyCartBar()}
      </div>
    );
  
}

export function renderFreeShippingProgressBar(ctx) {
  const { cartSummary, formatMoney, siteSettings } = ctx;
    if (siteSettings.enableFreeShippingBar === false || cartSummary.items.length === 0) return null;
    const isUnlocked = cartSummary.isFreeShippingUnlocked;
    const pct = cartSummary.freeShippingProgressPct;
    const rem = cartSummary.remainingForFreeShippingBase;

    return (
      <div className={`p-3.5 rounded-2xl border transition-all ${
        isUnlocked
          ? 'bg-[#0071E3]/10 border-[#0071E3]/40 text-fg'
          : 'bg-surface2 border-line text-fg'
      } space-y-2`}>
        <div className="flex items-center justify-between gap-2 text-xs font-extrabold">
          {isUnlocked ? (
            <div className="flex items-center gap-1.5 text-[#0066CC] dark:text-[#2997FF]">
              <span>🎉</span>
              <span>
                {cartSummary.isDiamondFreeShip
                  ? 'شحن مجاني دائم مفعّل بفضل مستواك الألماسي !'
                  : cartSummary.deliveryFeeBase > 0
                  ? `مبروك! حصلت على خصم توصيل — المتبقي عليك ${formatMoney(cartSummary.deliveryFeeBase)} فقط على هذا الطلب!`
                  : 'مبروك! حصلت على شحن مجاني بالكامل (0 ج.م) على هذا الطلب!'}
              </span>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <span>🚚</span>
              <span>
                أضف منتجات بقيمة <span className="text-[#0066CC] dark:text-[#2997FF] font-black">{formatMoney(rem)}</span> فقط للحصول على <span className="text-[#0066CC] dark:text-[#2997FF] font-black">شحن مجاني!</span>
              </span>
            </div>
          )}
          <span className="font-mono text-[11px] font-black text-[#0066CC] dark:text-[#2997FF] shrink-0">{isUnlocked ? '100%' : `${pct}%`}</span>
        </div>
        <div className="w-full h-2.5 bg-bg rounded-full overflow-hidden border border-line">
          <div
            className="h-full transition-all duration-500 rounded-full bg-gradient-to-r from-[#0071E3] to-[#2997FF]"
            style={{ width: `${Math.max(6, isUnlocked ? 100 : pct)}%` }}
          />
        </div>
      </div>
    );
  
}

export function renderSmartCrossSellBundles(ctx) {
  const { calculatePartPrice, currentGroup, formatMoney, getSmartCrossSellSuggestions, handleAddCrossSellBundleItem, siteSettings } = ctx;
    const suggestions = getSmartCrossSellSuggestions();
    if (suggestions.length === 0) return null;
    const discPct = Number(siteSettings.crossSellBundleDiscountPct) || 10;

    return (
      <div className="p-3.5 rounded-2xl bg-surface2/70 border border-[#0071E3]/35 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-fg flex items-center gap-1.5">
            <Sparkles className="w-4 h-4 text-[#0066CC] shrink-0" />
            <span>🎁 باقة مقترحة تكمل طلبك بخصم خاص (-{discPct}%)</span>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-[#0071E3] text-white text-[10px] font-black">
            خصم فوري بالسلة ⚡
          </span>
        </div>
        <p className="text-[11px] text-muted">
          أضف أي منتج من الباقة المقترحة الآن وسيُخصم <b>{discPct}%</b> من سعره فوراً داخل فاتورتك:
        </p>

        <div className="space-y-2">
          {suggestions.map(sug => {
            const pInfo = calculatePartPrice(sug, currentGroup);
            const bundledEgp = Math.max(1, Math.round(pInfo.baseEgpPrice * (1 - discPct / 100)));
            const savedEgp = Math.max(1, pInfo.baseEgpPrice - bundledEgp);
            return (
              <div
                key={sug.id}
                className="p-2.5 rounded-xl bg-surface border border-line flex items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <img
                    src={sug.image || PART_IMAGES.screen}
                    alt={sug.name}
                    loading="lazy"
                    onError={e => { e.currentTarget.onerror = null; e.currentTarget.src = PART_IMAGES.screen; }}
                    className="w-12 h-12 rounded-xl object-contain bg-surface2 border border-line p-1 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-xs font-extrabold text-fg truncate">{sug.name}</div>
                    <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                      <span className="text-xs font-black text-[#0066CC] dark:text-[#2997FF]">
                        {formatMoney(bundledEgp)}
                      </span>
                      <span className="text-[10px] text-muted line-through font-mono">
                        {formatMoney(pInfo.baseEgpPrice)}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#0071E3]/15 text-[#0066CC] dark:text-[#2997FF] text-[9px] font-black">
                        وفّر {formatMoney(savedEgp)}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleAddCrossSellBundleItem(sug)}
                  className="px-3.5 py-2 rounded-full bg-[#0071E3] hover:bg-[#0077ED] text-white text-[11px] font-black shrink-0 flex items-center gap-1 shadow-sm transition"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>أضف بـ {formatMoney(bundledEgp)}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    );
  
}

export function renderCashierImpulseShelf(ctx) {
  const { calculatePartPrice, currentGroup, formatMoney, getCashierImpulseItems, getPartQualityTiers, setSelectedQualityTiers, showToast, siteSettings, updateCartQty } = ctx;
    const impulseItems = getCashierImpulseItems();
    if (impulseItems.length === 0) return null;

    return (
      <div className="p-3.5 rounded-2xl bg-surface2/70 border border-line space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-black text-fg flex items-center gap-1.5">
            <span>🛒</span>
            <span>رف الكاشير السريع — منتجات مفيدة أضفها لطلبك</span>
          </div>
          <span className="text-[10px] font-bold text-accent-text">أقل من {(Number(siteSettings.cashierMaxPrice) || 1000).toLocaleString()} ج.م</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          {impulseItems.map(imp => {
            const pInfo = calculatePartPrice(imp, currentGroup);
            const tiers = getPartQualityTiers(imp, pInfo.baseEgpPrice);
            const econTier = siteSettings.enableQualityTiers !== false && Number(pInfo.baseEgpPrice) > (Number(siteSettings.cashierMaxPrice) || 1000)
              ? tiers[2]
              : tiers[0];
            const displayPriceEgp = econTier ? econTier.priceEgp : pInfo.baseEgpPrice;

            return (
              <div
                key={imp.id}
                className="p-2.5 rounded-xl bg-surface border border-line hover:border-[#0071E3] flex flex-col justify-between gap-2 transition"
              >
                <div className="flex items-center gap-2">
                  <img
                    src={imp.image || PART_IMAGES.screen}
                    alt={imp.name}
                    loading="lazy"
                    onError={e => { e.currentTarget.onerror = null; e.currentTarget.src = PART_IMAGES.screen; }}
                    className="w-10 h-10 rounded-lg object-contain bg-surface2 border border-line p-0.5 shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="text-[11px] font-extrabold text-fg line-clamp-2 leading-tight">{imp.name}</div>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-1 pt-1 border-t border-line">
                  <span className="text-xs font-black text-accent-text">{formatMoney(displayPriceEgp)}</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (econTier && econTier.id !== 'original') {
                        setSelectedQualityTiers(prev => ({ ...prev, [imp.id]: econTier.id }));
                      }
                      updateCartQty(imp.id, 1);
                      showToast(`🛒 تمت إضافة "${imp.name}" لطلبك من رف الكاشير!`, 'success');
                    }}
                    className="px-3 py-1 rounded-full bg-[#0071E3] hover:bg-[#0077ED] text-white text-[10px] font-black transition"
                  >
                    + أضف
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  
}

export function renderCartDrawer(ctx) {
  const { appliedPromo, applySpinPrizePromo, cartDrawerOpen, cartSummary, currentClient, formatMoney, renderCashierImpulseShelf, renderFreeShippingProgressBar, renderSmartCrossSellBundles, setCartDrawerOpen, setCartQtyDirect, setClientTab, setLoginModalOpen, siteSettings, spinWheelState, updateCartQty } = ctx;
    if (!cartDrawerOpen) return null;
    return (
      <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex justify-end" onClick={() => setCartDrawerOpen(false)}>
        <div className="w-full max-w-md bg-surface text-fg h-full shadow-2xl border-r border-line flex flex-col justify-between p-5" onClick={e => e.stopPropagation()}>
          <div className="flex items-center justify-between border-b border-line pb-3.5">
            <h3 className="text-base font-black text-fg flex items-center gap-2">
              <div className="w-8 h-8 rounded-full bg-[#0071E3]/15 text-[#0066CC] dark:text-[#2997FF] flex items-center justify-center">
                <ShoppingCart className="w-4 h-4" />
              </div>
              <span>سلة المشتريات ({cartSummary.totalQty} قطع)</span>
            </h3>
            <button
              onClick={() => setCartDrawerOpen(false)}
              className="w-8 h-8 rounded-full bg-surface2 hover:bg-[#0071E3] text-muted hover:text-white flex items-center justify-center transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto py-4 space-y-3">
            {renderFreeShippingProgressBar()}

            {spinWheelState?.spun && spinWheelState?.prize && !appliedPromo && (
              <div className="p-3 rounded-2xl bg-[#0071E3]/10 border border-[#0071E3]/35 flex items-center justify-between gap-2 text-xs">
                <span className="font-bold text-fg">
                  🎁 هديتك من العجلة جاهزة: <b>{spinWheelState.prize.shortLabel || spinWheelState.prize.label || ''}</b>
                </span>
                <button
                  type="button"
                  onClick={() => applySpinPrizePromo(spinWheelState.prize, false)}
                  className="px-3 py-1 rounded-full bg-[#0071E3] text-white font-black text-[11px]"
                >
                  تطبيق الهدية
                </button>
              </div>
            )}

            {cartSummary.items.length === 0 ? (
              <div className="text-center py-14 space-y-2 text-xs text-muted">
                <ShoppingCart className="w-10 h-10 text-muted/50 mx-auto" />
                <div className="font-bold">سلة المشتريات فارغة حالياً</div>
              </div>
            ) : (
              cartSummary.items.map(item => (
                <div
                  key={item.part.id}
                  className="p-3.5 rounded-[22px] bg-surface2/60 border border-line/70 space-y-2.5 transition"
                >
                  <div className="flex items-center justify-between gap-3">
                    <img
                      src={item.part.image || PART_IMAGES.screen}
                      alt={stripOrPrefix(item.part.name)}
                      loading="lazy"
                      onError={e => { e.currentTarget.onerror = null; e.currentTarget.src = PART_IMAGES.screen; }}
                      className="w-12 h-12 rounded-2xl object-contain bg-white p-1 border border-black/5 shrink-0"
                    />
                    <div className="text-xs min-w-0 flex-1">
                      <div className="font-semibold text-fg flex items-center gap-1.5 flex-wrap">
                        <span dir="auto" className="truncate">{stripOrPrefix(item.part.name)}</span>
                        {item.qualityTierLabel && (
                          <span className="px-2 py-0.5 rounded-full bg-surface text-accent-text border border-line text-[9px] font-black">
                            {item.qualityTierLabel}
                          </span>
                        )}
                        {item.bundlePct > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-[#0071E3] text-white text-[9px] font-black">
                            🎁 خصم الباقة -{item.bundlePct}%
                          </span>
                        )}
                        {item.qtyDiscountPct > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-[#0071E3]/15 text-[#0066CC] dark:text-[#2997FF] text-[9px] font-black">
                            🏷️ خصم الكميات -{item.qtyDiscountPct}%
                          </span>
                        )}
                        {item.cashbackEnabled && (
                          <span className="px-2 py-0.5 rounded-full bg-[#0071E3]/15 text-[#0066CC] dark:text-[#2997FF] border border-[#0071E3]/30 text-[9px] font-black">
                            💰 كاش باك {item.cashbackPct}% (+{formatMoney(item.lineCashbackBase)})
                          </span>
                        )}
                      </div>
                      <div className="text-muted mt-1 flex items-center gap-2">
                        <span>اللون: {item.color} • <b className="text-fg tabular-nums">{formatMoney(item.priceInfo.baseEgpPrice)}</b></span>
                        {item.originalUnitBase > item.priceInfo.baseEgpPrice && (
                          <span className="line-through text-[10px] font-mono">{formatMoney(item.originalUnitBase)}</span>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 bg-surface border border-line rounded-full p-1 shrink-0">
                      <button
                        onClick={() => updateCartQty(item.part.id, 1)}
                        className="w-7 h-7 rounded-full bg-[#0071E3] hover:bg-[#0071E3] text-white flex items-center justify-center transition"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min="0"
                        value={item.qty}
                        onFocus={e => e.target.select()}
                        onChange={e => setCartQtyDirect(item.part.id, e.target.value)}
                        className="w-10 text-center text-xs font-black bg-transparent border-0 focus:outline-none"
                      />
                      <button
                        onClick={() => updateCartQty(item.part.id, -1)}
                        className="w-7 h-7 rounded-full bg-surface2 text-fg hover:text-rose-500 flex items-center justify-center transition"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {siteSettings.enableBuyMoreSaveMore !== false && item.qty < (Number(siteSettings.qtyTier3Min) || 3) && (
                    <div className="pt-2 border-t border-line/70 flex items-center justify-between gap-2 text-[10px]">
                      <span className="text-muted font-bold">
                        {item.qty === 1
                          ? `💡 اشتري ${siteSettings.qtyTier2Min || 2} بخصم ${siteSettings.qtyTier2DiscountPct || 5}%، أو ${siteSettings.qtyTier3Min || 3} بخصم ${siteSettings.qtyTier3DiscountPct || 10}%`
                          : `زوّد قطعة كمان واحصل على خصم ${siteSettings.qtyTier3DiscountPct || 10}%!`}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateCartQty(item.part.id, 1)}
                        className="px-2.5 py-1 rounded-full bg-[#0071E3]/15 hover:bg-[#0071E3] text-[#0066CC] dark:text-[#2997FF] hover:text-white font-black shrink-0 transition"
                      >
                        + زوّد قطعة ووفّر
                      </button>
                    </div>
                  )}
                </div>
              ))
            )}

            {renderSmartCrossSellBundles()}
            {renderCashierImpulseShelf()}
          </div>

          <div className="border-t border-line pt-3.5 space-y-2.5">
            {(cartSummary.bundleDiscountTotalBase > 0 || cartSummary.qtyDiscountTotalBase > 0) && (
              <div className="p-2.5 rounded-2xl bg-[#0071E3]/10 border border-[#0071E3]/30 text-[11px] font-bold text-[#0066CC] dark:text-[#2997FF] space-y-0.5">
                {cartSummary.bundleDiscountTotalBase > 0 && (
                  <div className="flex justify-between">
                    <span>🎁 وفّرت من خصم الباقة الذكية:</span>
                    <span>-{formatMoney(cartSummary.bundleDiscountTotalBase)}</span>
                  </div>
                )}
                {cartSummary.qtyDiscountTotalBase > 0 && (
                  <div className="flex justify-between">
                    <span>🏷️ وفّرت من خصم الكميات:</span>
                    <span>-{formatMoney(cartSummary.qtyDiscountTotalBase)}</span>
                  </div>
                )}
              </div>
            )}
            {cartSummary.expectedCashbackBase > 0 && (
              <div className="p-2.5 rounded-2xl bg-surface2 border border-[#0071E3]/35 flex items-center justify-between text-xs font-extrabold text-[#0066CC] dark:text-[#2997FF]">
                <span>💰 كاش باك يُضاف لمحفظتك فور الاستلام:</span>
                <span>+{formatMoney(cartSummary.expectedCashbackBase)}</span>
              </div>
            )}
            <div className="flex justify-between items-baseline text-sm font-black text-fg px-1">
              <span>إجمالي السلة الصافي:</span>
              <span className="text-lg font-black text-[#0066CC] dark:text-[#2997FF] font-mono">{formatMoney(cartSummary.subtotalBase)}</span>
            </div>
            <button
              disabled={!(cartSummary.items || []).length}
              onClick={() => {
                setCartDrawerOpen(false);
                if (!currentClient) {
                  setLoginModalOpen(true);
                } else {
                  setClientTab('checkout');
                }
              }}
              className="w-full py-3.5 rounded-full bg-gradient-to-r from-[#0071E3] to-[#0077ED] hover:from-[#0071E3] hover:to-[#0071E3] text-white text-xs sm:text-sm font-black shadow-[0_8px_22px_rgba(37,99,235,0.38)] transition disabled:opacity-40 disabled:pointer-events-none"
            >
              إتمام الطلب والدفع ←
            </button>
          </div>
        </div>
      </div>
    );
  
}

export function renderVipRouteView(ctx) {
  const { clientCompletedOrderCount, publicParts, renderProductCard, setClientTab, vipCatalogParts, vipMinOrders } = ctx;
    const progressPct = Math.min(100, Math.round((clientCompletedOrderCount / vipMinOrders) * 100));
    const remainingOrders = Math.max(0, vipMinOrders - clientCompletedOrderCount);
    const displayVipItems = vipCatalogParts.length > 0 ? vipCatalogParts : publicParts.slice(0, 8);

    return (
      <div className="max-w-7xl mx-auto px-4 py-6 space-y-6">
        <div className="relative rounded-3xl overflow-hidden bg-gradient-to-r from-slate-950 via-slate-950 to-slate-900 text-white p-6 sm:p-8 border-2 border-amber-400/50 shadow-2xl">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-3 max-w-2xl">
              <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-amber-400 text-slate-950 text-xs font-black">
                <Award className="w-4 h-4" />
                <span>👑 الرابط الخاص لنادي كبار العملاء — ELZOGHBI PRIVATE VIP</span>
              </div>
              <h1 className="text-xl sm:text-3xl font-black tracking-wide text-amber-300">
                عروض وباكدجات حصرية وأسعار خاصة لعملائنا المميزين
              </h1>
              <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                وصلت إلى هذا القسم عبر <b>الرابط الخاص لعملاء الـ VIP</b> (المخصص للعملاء الذين أتموا {vipMinOrders} طلبات فأكثر). جميع الأسعار هنا مخفضة حصرياً لك ولا تظهر للزوار العاديين.
              </p>
            </div>

            <div className="bg-white/10 backdrop-blur-md rounded-2xl p-4 sm:p-5 border border-white/15 min-w-[270px] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-amber-300">حالة الرابط الخاص:</span>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-black bg-emerald-400 text-slate-950">
                  👑 مفعّل لك الآن ✓
                </span>
              </div>
              <div className="text-[11px] text-accent-text font-bold">
                ✓ استمتع بأسعار الـ VIP الحصرية وأولوية التجهيز والشحن الفوري
              </div>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h2 className="text-base sm:text-lg font-black text-fg flex items-center gap-2">
              <span>👑</span>
              <span>منتجات وباكدجات الـ VIP الحصرية ({displayVipItems.length} عروض)</span>
            </h2>
            <button
              type="button"
              onClick={() => setClientTab('home')}
              className="text-xs font-extrabold text-accent-text hover:underline"
            >
              ← العودة للرئيسية
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {displayVipItems.map(part => renderProductCard(part))}
          </div>
        </div>
      </div>
    );
  
}

export function renderFilterSheet(ctx) {
  const { filterSheet, filterSheetQuery, isCategoryHidden, partPassesStoreFilters, publicBrands, publicModels, publicParts, selectedBrand, selectedCategory, selectedModelId, setFilterSheet, setFilterSheetQuery, setSelectedBrand, setSelectedCategory, setSelectedModelId } = ctx;
    if (!filterSheet) return null;
    const q = filterSheetQuery.trim().toLowerCase();
    let title = '';
    let rows = [];
    let current = 'ALL';
    let pick = () => {};
    if (filterSheet === 'brand') {
      title = 'اختار الماركة';
      rows = [{ id: 'ALL', label: 'كل الماركات' }, ...publicBrands.map(b => ({ id: b, label: b }))];
      current = selectedBrand;
      pick = id => { setSelectedBrand(id); setSelectedModelId('ALL'); setSelectedCategory('ALL'); };
    } else if (filterSheet === 'category') {
      title = 'اختار التصنيف';
      const counts = {};
      publicParts.filter(pt => partPassesStoreFilters(pt, true)).forEach(pt => {
        const nc = normalizePartCategory(pt.category, pt.name);
        if (nc && !isCategoryHidden(nc)) {
          counts[nc] = (counts[nc] || 0) + 1;
        }
      });
      rows = [{ id: 'ALL', label: 'كل التصنيفات' }, ...Object.keys(counts).map(c => ({ id: c, label: c }))];
      current = selectedCategory;
      pick = id => setSelectedCategory(id);
    } else {
      title = 'اختار الموديل';
      rows = [
        { id: 'ALL', label: 'كل الموديلات' },
        ...publicModels
          .filter(m => selectedBrand === 'ALL' || m.brand === selectedBrand)
          .map(m => ({ id: m.id, label: m.name, sub: m.brand, image: m.image || PART_IMAGES.screen }))
      ];
      current = selectedModelId;
      pick = id => { setSelectedModelId(id); setSelectedCategory('ALL'); };
    }
    const shown = rows.filter(r => !q || r.label.toLowerCase().includes(q) || (r.sub || '').toLowerCase().includes(q));
    return (
      <div className="fixed inset-0 z-[60] bg-nav flex items-end sm:items-center justify-center sm:p-4" onClick={() => setFilterSheet(null)}>
        <div onClick={e => e.stopPropagation()} className="bg-surface w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
          <div className="shrink-0 p-4 pb-2 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-extrabold text-fg">{title}</h3>
              <button type="button" onClick={() => setFilterSheet(null)} className="w-10 h-10 rounded-xl bg-surface2 flex items-center justify-center">
                <X className="w-5 h-5" />
              </button>
            </div>
            {rows.length > 8 && (
              <input
                type="text"
                value={filterSheetQuery}
                onChange={e => setFilterSheetQuery(e.target.value)}
                placeholder="دوّر هنا..."
                className="w-full px-3 py-2.5 rounded-xl border border-line bg-surface2 text-sm"
              />
            )}
          </div>
          <div className="flex-1 overflow-y-auto px-3 pb-2 space-y-1">
            {shown.length === 0 && <div className="py-8 text-center text-xs text-muted">مفيش نتايج</div>}
            {shown.map(r => (
              <button
                key={r.id}
                type="button"
                onClick={() => { pick(r.id); setFilterSheet(null); }}
                className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl text-right transition ${current === r.id ? 'bg-blue-50 border border-blue-300' : 'hover:bg-surface2 border border-transparent'}`}
              >
                {r.image && <img src={r.image} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0" />}
                <span className="flex-1 min-w-0">
                  <span className="block text-sm font-extrabold text-fg truncate">{r.label}</span>
                  {r.sub && <span className="block text-[11px] text-muted">{r.sub}</span>}
                </span>
                {current === r.id && <span className="text-blue-600 font-black shrink-0">✓</span>}
              </button>
            ))}
          </div>
          <div className="shrink-0 p-3 border-t border-line" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
            <button type="button" onClick={() => setFilterSheet(null)} className="w-full py-3 rounded-xl bg-blue-600 text-white font-extrabold text-sm">
              عرض النتايج
            </button>
          </div>
        </div>
      </div>
    );
  
}
