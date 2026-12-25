# Replay dashboard: prompt metrics

- **Revision:** 1, default variant. Explicitly approved in chat for the dashboard update.
- **Scope:** Add Total prompt tokens and Avg. prompt after first to the chart and run details. Peak context stays. Use a single metric dropdown instead of the three-choice switch; the default is still Wall time.
- **Populated:** Fictional baseline and pruning runs show similar peaks but much smaller repeated prompts. The chart and details reuse the existing read-only workflows. Filters, summary, table, and production refresh behavior stay unchanged.
- **Older reports:** Show metrics if known; omit missing chart points and use a dash in run details. Show the empty chart state if none can be plotted.
- **Limits:** No live data or model calls. Shared toolbar state changes reset local interactions.
- **Review:** Compare Peak context with Total prompt tokens, then open a point and look for both new numbers. Switch to Older reports and select Avg. prompt after first to check the missing-data behavior.
