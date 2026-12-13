-- OpenCode was removed: films run on Claude Code only, so its settings (seeded by 0137_opencode_engine) go.
delete from settings where key in ('engine.research_runner', 'engine.build_runner', 'engine.opencode_research_model', 'engine.opencode_build_model', 'engine.opencode_path', 'engine.opencode_sees_pictures');
