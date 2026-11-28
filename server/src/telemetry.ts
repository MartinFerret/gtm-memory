import { context, trace } from '@opentelemetry/api';
import { AsyncLocalStorageContextManager } from '@opentelemetry/context-async-hooks';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-proto';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchSpanProcessor, TracerProvider } from '@opentelemetry/sdk-trace';
import { OpenTelemetry } from '@ai-sdk/otel';
import { registerTelemetry } from 'ai';
import type { Environment } from './environment.ts';

/** Registers the global tracer. Without a URL nothing is exported and spans are no-ops. */
export function startTelemetry(options: { otlpTracesUrl: string | undefined; environment: Environment }) {
  if (!options.otlpTracesUrl) return { shutdown: async () => {} };

  context.setGlobalContextManager(new AsyncLocalStorageContextManager());
  const provider = new TracerProvider({
    resource: resourceFromAttributes({
      'service.name': 'gtm-memory',
      'deployment.environment.name': options.environment,
    }),
    spanProcessors: [new BatchSpanProcessor({ exporter: new OTLPTraceExporter({ url: options.otlpTracesUrl }) })],
  });
  trace.setGlobalTracerProvider(provider);
  // Model calls made through the AI SDK emit GenAI spans on the same provider.
  registerTelemetry(new OpenTelemetry());
  return { shutdown: () => provider.shutdown() };
}

export const tracer = () => trace.getTracer('gtm-memory');
