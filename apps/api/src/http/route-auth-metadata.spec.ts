import 'reflect-metadata';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { Reflector } from '@nestjs/core';
import { describe, expect, it } from 'vitest';
import { Auth } from './decorators.ts';
import { HTTP_CONTROLLERS } from './http.module.ts';

describe('HTTP controller route metadata', () => {
  it('declares an explicit @Auth level on every registered route handler', () => {
    const reflector = new Reflector();
    let routeCount = 0;

    for (const ControllerClass of HTTP_CONTROLLERS) {
      const proto = ControllerClass.prototype as unknown as Record<string, unknown>;
      for (const name of Object.getOwnPropertyNames(proto)) {
        if (name === 'constructor') continue;
        const handler = proto[name];
        if (typeof handler !== 'function') continue;

        const path = Reflect.getMetadata(PATH_METADATA, handler);
        const method = Reflect.getMetadata(METHOD_METADATA, handler);
        if (path === undefined && method === undefined) continue;

        routeCount += 1;
        const authLevel = reflector.getAllAndOverride(Auth, [handler, ControllerClass]);
        expect(authLevel, `${ControllerClass.name}.${name} is missing @Auth(...)`).toMatch(
          /^(public|user|admin)$/,
        );
      }
    }

    expect(routeCount).toBeGreaterThanOrEqual(21);
  });
});
