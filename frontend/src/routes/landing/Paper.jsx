// Paper objects for the landing page: the only things on the page drawn as physical sheets.
// `masked` paints the photo and the ID number over with solid --redact; the card's 'blurred' mode shows the weaker alternative.

// A printed ID copy, portrait, as a customer would hand it in at the counter.
export function Sheet({ masked = false }) {
  return (
    <div className={`sheet${masked ? ' masked' : ''}`}>
      <div className="sheet-head">
        <span className="emblem" />
        <span className="rule" />
      </div>
      <div className="sheet-body">
        <span className="photo">
          <i className="bo" />
        </span>
        <span className="fields">
          <i />
          <i className="short" />
          <i />
          <i className="short" />
        </span>
      </div>
      <span className="number">
        4821 7730 1956
        <i className="bo" />
      </span>
      <span className="fields foot">
        <i />
        <i />
        <i className="short" />
      </span>
    </div>
  );
}

// The same document as a small landscape card, for side-by-side comparison.
export function IdCard({ mode = 'plain' }) {
  return (
    <div className={`idcard ${mode}`}>
      <div className="sheet-head">
        <span className="emblem" />
        <span className="rule" />
      </div>
      <div className="sheet-body">
        <span className="photo">
          <i className="bo" />
        </span>
        <span className="fields">
          <i />
          <i className="short" />
          <span className="number">
            4821 7730 1956
            <i className="bo" />
          </span>
        </span>
      </div>
    </div>
  );
}
