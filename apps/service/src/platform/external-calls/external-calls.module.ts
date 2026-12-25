import { Module } from "@nestjs/common";
import { trace } from "@opentelemetry/api";
import { SystemHealthRecorder } from "../system-health/system-health-recorder.js";
import { TELEMETRY_SCOPE } from "../telemetry/telemetry.js";
import { ExternalCalls } from "./external-calls.js";

/**
 * The one `ExternalCalls` of the service, for each module that calls another machine to import. An
 * app without the global System health recorder, such as most tests', records nothing.
 */
@Module({
  providers: [
    {
      provide: ExternalCalls,
      inject: [{ token: SystemHealthRecorder, optional: true }],
      useFactory: (recorder?: SystemHealthRecorder) =>
        new ExternalCalls(trace.getTracer(TELEMETRY_SCOPE), recorder),
    },
  ],
  exports: [ExternalCalls],
})
export class ExternalCallsModule {}
