import React from 'react';

/**
 * Section-level Error Boundary for ELZOGHBI MARKET.
 * Isolates runtime errors inside any section (Storefront, Cart, Checkout,
 * Account, Karambo, Admin tabs) so a single section fault never crashes the whole store.
 */
export class SectionErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: String(error?.message || error || 'خطأ غير متوقع في عرض هذا القسم')
    };
  }

  componentDidCatch(error, info) {
    try {
      console.error(`[ELZOGHBI SectionErrorBoundary:${this.props.sectionName || 'section'}]`, error, info);
    } catch {}
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
    if (typeof this.props.onRetry === 'function') {
      try { this.props.onRetry(); } catch {}
    }
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    const title = this.props.title || 'تعذّر تحميل هذا القسم مؤقتاً';
    const compact = Boolean(this.props.compact);

    return (
      <div
        dir="rtl"
        role="alert"
        className={`w-full rounded-2xl border border-rose-500/30 bg-surface text-fg text-center shadow-sm ${
          compact ? 'p-4 my-2' : 'p-6 sm:p-8 my-4 max-w-2xl mx-auto'
        }`}
      >
        <div className="w-11 h-11 mx-auto mb-3 rounded-2xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-center text-xl">
          ⚠️
        </div>
        <h3 className="text-base font-extrabold text-fg mb-1.5">{title}</h3>
        <p className="text-xs sm:text-sm text-muted leading-relaxed mb-4">
          حصل خطأ لحظي داخل هذا الجزء فقط، وباقي الموقع شغّال طبيعي. جرّب إعادة المحاولة دلوقتي.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={this.handleRetry}
            className="px-4 py-2 rounded-xl bg-[#0071E3] hover:bg-[#0077ED] text-white text-xs sm:text-sm font-bold transition shadow-sm"
          >
            🔄 إعادة المحاولة
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-xl border border-line bg-surface2 hover:bg-surface text-fg text-xs sm:text-sm font-bold transition"
          >
            تحديث الصفحة
          </button>
        </div>
      </div>
    );
  }
}

export default SectionErrorBoundary;
