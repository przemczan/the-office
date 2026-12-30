import { OPTIONAL_DEPS_METADATA, PARAMTYPES_METADATA } from "@nestjs/common/constants";

type Dependency = abstract new (...args: never[]) => unknown;

/**
 * `type` made with the dependencies `given`, each found by its class rather than its place, so a new
 * constructor parameter moves none of them. Any other gets an empty stand-in, or is left out where
 * `type` declares it `@Optional()`.
 */
export function madeWithStandIns<T>(
  type: abstract new (...args: never[]) => T,
  given: readonly (readonly [Dependency, unknown])[],
): T {
  const dependencies = Reflect.getMetadata(PARAMTYPES_METADATA, type) as readonly Dependency[];
  const optional = (Reflect.getMetadata(OPTIONAL_DEPS_METADATA, type) ?? []) as readonly number[];
  const values = new Map(given);
  for (const dependency of values.keys()) {
    if (!dependencies.includes(dependency)) {
      throw new Error(`${type.name} doesn't depend on ${dependency.name}`);
    }
  }
  const args = dependencies.map((dependency, index) => {
    if (values.has(dependency)) return values.get(dependency);
    return optional.includes(index) ? undefined : {};
  });
  return Reflect.construct(type, args) as T;
}
