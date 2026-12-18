# UI design and review

Apply these rules whenever building or changing a UI in this project. Adapted from [birep’s public-domain UI smells guide](https://gist.github.com/birep/bb865b2799d3f86d55fde62d7911afbb).

- Start with the user’s question. Show the answer, action or comparison before background material. Keep the main workspace prominent and secondary settings within reach.
- Every element should orient the user, explain a decision or communicate state. Remove decoration that serves none of those purposes: numbered eyebrows, slogans, fake telemetry, glowing gradients, redundant icons and stacked cards.
- Use plain task language. Explain an unfamiliar term once, with a concrete example. Keep implementation notes and long qualifications in Methods. Do not repeat a label as a hint.
- Use spacing, alignment, typography and quiet dividers before adding containers. Use neutral surfaces and one action accent. Reserve other colors for consistent data categories and exceptions. Don’t rely on color alone.
- Use a consistent icon style for actions with accessible names. No decorative emoji in headings or controls. Developer marks and country flags are data. Keep the requested mascot playful, brief and respectful of reduced motion; never autoplay sound.
- Give mobile its own hierarchy. Lead with the model, source and rate. Put raw counts, confidence intervals and extra controls in accessible disclosures. Avoid nested scrolling, sticky chrome on phones, clipped labels and touch targets that require hover.
- Keep denominators, unknown values, partial results and comparisons honest. A missing value is not zero. Never hide an important limitation to simplify a chart. Preserve filters, keyboard controls and shared links.
- Before shipping, inspect rendered light and dark layouts on a narrow phone and desktop, including long names, empty results, open controls and missing data. Test taps, keyboard focus, sorting, resizing and direct links. Check whether each item could be removed without making the task harder.

Edit the source templates in `web/`, not generated reports. Rebuild from a trusted sanitized snapshot for UI-only changes. Verify the embedded data and downloads are unchanged. Keep private local views and raw evaluation records out of the public build.
