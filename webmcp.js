// Only read the public cards. Message submission stays in the existing form.
(() => {
  const context = document.modelContext ?? navigator.modelContext;
  if (!context?.registerTool) return;

  async function register() {
    const controller = new AbortController();
    window.addEventListener('pagehide', () => controller.abort(), { once: true });
    try {
      await context.registerTool({
        name: 'list_portfolio_projects',
        description: 'List Carlos Mezquita’s featured projects, summaries and links.',
        inputSchema: { type: 'object', properties: {}, additionalProperties: false },
        annotations: { readOnlyHint: true },
        async execute() {
          const projects = Array.from(document.querySelectorAll('#project-cards article'), card => ({
            id: card.id,
            title: card.querySelector('h3').textContent,
            summary: card.querySelector('p').textContent,
            url: new URL('#' + card.id, location.origin + location.pathname).href,
          }));
          return { content: [{ type: 'text', text: JSON.stringify(projects) }] };
        },
      }, { signal: controller.signal });
    } catch {
      // Registration is optional in browsers with partial WebMCP support.
      controller.abort();
    }
  }
  register();
  window.addEventListener('pageshow', event => { if (event.persisted) register(); });
})();
