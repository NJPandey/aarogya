'use client';

import { resetLocalDemo } from './local-api';

/**
 * Disclosure + one-click recovery for the browser-local demo. There is no
 * server or shared clinic data here: everything the visitor changes stays in
 * this Chrome profile's localStorage until they reset it.
 */
export function LocalDemoBar() {
  const onReset = () => {
    if (window.confirm('Reset the local AarogyaOS demo? All changes saved in this browser will be removed.')) {
      resetLocalDemo();
    }
  };
  return (
    <aside className="demo-local-bar" aria-label="Local demo data">
      <span className="demo-local-dot" aria-hidden="true" />
      <span>
        <strong>Local demo</strong> · saved in this browser · synthetic data
      </span>
      <button type="button" className="demo-local-reset" onClick={onReset}>
        Reset demo
      </button>
    </aside>
  );
}
