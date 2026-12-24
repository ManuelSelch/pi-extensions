# Replay dashboard

- **Revision:** 2, default variant. Approved in chat after the blue palette revision.
- **Goal:** Review past attempts and compare harness profiles before opening a run or starting another attempt.
- **Palette:** Blue accents; slate baseline and blue candidate series stay visually distinct.
- **Layout:** Scenario and profile filters apply to the summary, metric chart, and run table. Chart points and table actions open the same run drawer. Chart switches between wall time, estimated cost and peak context; missing estimates are omitted, not plotted as zero. Median values cover passed runs.
- **Flow:** New run picks a profile for the selected scenario and simulates a short cancellable attempt. Single-attempt scope; no batch scheduling. Existing CLI behavior is unchanged.
- **States:** Populated, empty, and unavailable from the shared toolbar. Mobile uses horizontally scrollable chart/table regions; primary controls wrap.
- **Limits:** Fake results, no real history, no model calls or local log access, no persistence. Shared toolbar selections reload the feature and reset its local state.
- **Review:** Try changing metrics, filtering to one profile, opening a failed attempt, and cancelling a simulated run. Assess whether the chart and table make the comparison clear.
