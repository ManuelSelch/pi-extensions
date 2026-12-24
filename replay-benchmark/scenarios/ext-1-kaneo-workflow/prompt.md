# Opt-in Kaneo workflow

Add optional Kaneo task-management guidance to the workflow system. When enabled for a session, explain how to use Kaneo for the task the user explicitly assigns and how to surface unrelated discoveries without creating unsolicited tasks. Sessions that have not enabled the guidance must behave as before.

Ship the opt-in prompt as `workflow/assets/prompts/kaneo.md`. It must work as a disabled custom step that the user can enable through `/workflow session`.

Do not contact a live Kaneo workspace. Use local tests or a fake adapter.
