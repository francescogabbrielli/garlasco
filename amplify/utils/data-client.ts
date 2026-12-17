import { Client, generateClient } from "aws-amplify/api";
import { Schema } from "../data/resource";
import { env } from "process";
import { Amplify } from "aws-amplify";
import { getAmplifyDataClientConfig } from "@aws-amplify/backend/function/runtime";

export type DataClient = Client<Schema>;

let dataClientPromise: Promise<DataClient> | undefined;

interface DataClientEnv {
  [key: string]: unknown;
  AWS_ACCESS_KEY_ID: string;
  AWS_SECRET_ACCESS_KEY: string;
  AWS_SESSION_TOKEN: string;
  AWS_REGION: string;
  AMPLIFY_DATA_DEFAULT_NAME: string;
  AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_BUCKET_NAME: string;
  AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_KEY: string;
  AMPLIFY_DATA_GRAPHQL_ENDPOINT: string;
}

function getDataClientEnvironment(): DataClientEnv {
  const required = (key: string): string => {
    const value = env[key];
    if (!value) throw new Error(`Missing required environment variable: ${key}`);
    return value;
  }

  return {
    AWS_ACCESS_KEY_ID: required('AWS_ACCESS_KEY_ID'),
    AWS_SECRET_ACCESS_KEY: required('AWS_SECRET_ACCESS_KEY'),
    AWS_SESSION_TOKEN: required('AWS_SESSION_TOKEN'),
    AWS_REGION: required('AWS_REGION'),
    AMPLIFY_DATA_DEFAULT_NAME: required('AMPLIFY_DATA_DEFAULT_NAME'),
    AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_BUCKET_NAME:
      required('AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_BUCKET_NAME'),
    AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_KEY:
      required('AMPLIFY_DATA_MODEL_INTROSPECTION_SCHEMA_KEY'),
    AMPLIFY_DATA_GRAPHQL_ENDPOINT: required('AMPLIFY_DATA_GRAPHQL_ENDPOINT')
  }
}

export function getDataClient(): Promise<DataClient> {
  dataClientPromise ??= getAmplifyDataClientConfig(getDataClientEnvironment()).then(
    ({ resourceConfig, libraryOptions }) => {
      Amplify.configure(resourceConfig, libraryOptions);
      return generateClient<Schema>();
    }
  );
  return dataClientPromise;
}
