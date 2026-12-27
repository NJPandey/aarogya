/**
 * NestJS decorators are dependency-injection metadata only. The static demo
 * instantiates the same service classes directly, so they become harmless
 * no-ops in this browser bundle.
 */
export function Injectable(): ClassDecorator {
  return () => undefined;
}

export function Inject(_token?: unknown): ParameterDecorator {
  return () => undefined;
}
