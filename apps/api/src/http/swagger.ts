import { applyDecorators } from '@nestjs/common';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { ApiQuery, DocumentBuilder, SwaggerModule, type SchemaObject } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * Converts a Zod 4 schema from @chula-marketplace/shared into an OpenAPI 3.0 SchemaObject
 * so Swagger stays in sync with runtime validation without duplicating DTO classes.
 */
export function zodOpenApi(schema: z.ZodType): SchemaObject {
  const jsonSchema = z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io: 'input',
    unrepresentable: 'any',
  }) as Record<string, unknown>;
  delete jsonSchema['$schema'];
  return jsonSchema as SchemaObject;
}

/**
 * Converts a Zod 4 object schema for query parameters into individual @ApiQuery decorators
 * so Swagger UI renders every query parameter with its type, enum, default, and bounds.
 */
export function ApiZodQuery(
  schema: z.ZodType,
  descriptions?: Record<string, string>,
): MethodDecorator {
  const jsonSchema = zodOpenApi(schema);
  const properties = (jsonSchema.properties ?? {}) as Record<string, SchemaObject>;
  const requiredSet = new Set(Array.isArray(jsonSchema.required) ? jsonSchema.required : []);

  const decorators = Object.entries(properties).map(([name, rawProp]) => {
    let propSchema: SchemaObject = rawProp;
    if (Array.isArray(rawProp.anyOf)) {
      const hasString = rawProp.anyOf.some((s) => 'type' in s && s.type === 'string');
      if (hasString) {
        propSchema = { type: 'string' };
      }
    }

    return ApiQuery({
      name,
      required: requiredSet.has(name),
      schema: propSchema,
      ...(descriptions?.[name] ? { description: descriptions[name] } : {}),
    });
  });

  return applyDecorators(...decorators);
}

/**
 * Mounts Swagger UI at /docs and OpenAPI JSON at /docs-json.
 * Called only outside production so internal API docs are never exposed on the home server.
 */
export function setupSwagger(app: NestFastifyApplication): void {
  const docConfig = new DocumentBuilder()
    .setTitle('Chula Dorm Marketplace API')
    .setDescription(
      'Internal home-server API called by the Next.js BFF. Click Authorize to set X-Internal-Token (required on every /v1 route) and optionally Authorization: Session <token> for authenticated routes.',
    )
    .setVersion('1.0')
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'X-Internal-Token',
        description: 'Internal BFF token from INTERNAL_API_TOKENS in .env',
      },
      'internal-token',
    )
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'Authorization',
        description: 'Format: Session <raw-token> (returned by POST /v1/auth/google)',
      },
      'session',
    )
    .addSecurityRequirements('internal-token')
    .build();

  const documentFactory = () => SwaggerModule.createDocument(app, docConfig);
  SwaggerModule.setup('docs', app, documentFactory, {
    swaggerOptions: {
      persistAuthorization: true,
    },
  });
}
