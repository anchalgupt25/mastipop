// The example job card a pro would receive: on the home page's pros band and the /pros hero.
export function ExampleJob() {
  return (
    <div className="job" role="img" aria-label="Example job a pro would receive: balloon arch and truck backdrop, Saturday December 12 in Fremont, payout $420">
      <div className="job-top" aria-hidden="true">
        <span className="job-new">New job for you</span>
        <span style={{ fontSize: 12, color: "var(--ink-muted)", fontWeight: 600 }}>EXAMPLE</span>
      </div>
      <div aria-hidden="true" style={{ display: "contents" }}>
        <h3>Balloon arch + truck backdrop</h3>
        <dl>
          <dt>When</dt>
          <dd>Sat, Dec 12 · setup 2 pm</dd>
          <dt>Where</dt>
          <dd>Fremont · home party</dd>
          <dt>Guests</dt>
          <dd>15 kids, 25 adults</dd>
          <dt>Theme</dt>
          <dd>Trucks, yellow and blue</dd>
        </dl>
        <div className="payout">
          <span>You receive</span>
          <strong>$420</strong>
        </div>
        <div className="job-btns">
          <span className="no">Not available</span>
          <span className="yes">Accept</span>
        </div>
      </div>
    </div>
  );
}
