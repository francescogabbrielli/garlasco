import { CfnResource } from 'aws-cdk-lib';
import type { Construct } from 'constructs';

const conversationCreateRequestTemplate = (modelName: string) => `## [Start] Create Request template. **
#set( $args = $util.defaultIfNull($ctx.stash.transformedArgs, $ctx.args) )
#set( $mergedValues = $util.defaultIfNull($ctx.stash.defaultValues, {}) )
$util.qr($mergedValues.putAll($util.defaultIfNull($args.input, {})))
$util.qr($mergedValues.put("__typename", "${modelName}"))
#set( $ttl = $util.time.nowEpochSeconds() + 2592000 )
$util.qr($mergedValues.put("ttl", $ttl))
#set( $PutObject = {
  "version": "2018-05-29",
  "operation": "PutItem",
  "attributeValues": $util.dynamodb.toMapValues($mergedValues),
  "condition": $condition
} )
#if( $args.condition )
  $util.qr($ctx.stash.conditions.add($args.condition))
#end
#if( $ctx.stash.metadata.modelObjectKey )
  #set( $keyConditionExpr = {} )
  #set( $keyConditionExprNames = {} )
  #foreach( $entry in $ctx.stash.metadata.modelObjectKey.entrySet() )
    $util.qr($keyConditionExpr.put("keyCondition$velocityCount", {"attributeExists": false}))
    $util.qr($keyConditionExprNames.put("#keyCondition$velocityCount", "$entry.key"))
  #end
  $util.qr($ctx.stash.conditions.add($keyConditionExpr))
#else
  $util.qr($ctx.stash.conditions.add({"id": {"attributeExists": false}}))
#end
#set( $Conditions = $null )
#if( $ctx.stash.conditions && $ctx.stash.conditions.size() != 0 )
  #set( $mergedConditions = {"and": $ctx.stash.conditions} )
  #set( $Conditions = $util.parseJson($util.transform.toDynamoDBConditionExpression($mergedConditions)) )
  #if( $Conditions.expressionValues && $Conditions.expressionValues.size() == 0 )
    #set( $Conditions = {"expression": $Conditions.expression, "expressionNames": $Conditions.expressionNames} )
  #end
#end
#if( $Conditions )
  #if( $keyConditionExprNames )
    $util.qr($Conditions.expressionNames.putAll($keyConditionExprNames))
  #end
  $util.qr($PutObject.put("condition", $Conditions))
#end
#if( $ctx.stash.metadata.modelObjectKey )
  $util.qr($PutObject.put("key", $ctx.stash.metadata.modelObjectKey))
#else
  #set( $Key = {"id": $util.dynamodb.toDynamoDB($mergedValues.id)} )
  $util.qr($PutObject.put("key", $Key))
#end
$util.toJson($PutObject)
## [End] Create Request template. **`;

/**
 * Applies 30-day DynamoDB TTL to Amplify-generated conversation and message tables.
 *
 * Amplify currently has no conversation TTL option. This workaround matches generated
 * CDK construct paths and replaces generated AppSync create-resolver templates, which
 * are implementation details and may change after Amplify upgrades.
 *
 * The resolver stores `ttl` as epoch seconds on newly created records. Existing records
 * without `ttl` are unaffected, and DynamoDB removes expired records asynchronously.
 */
export function configureConversationRetention(data: Construct): void {
  for (const construct of data.node.findAll()) {
    if (!(construct instanceof CfnResource)) continue;

    const path = construct.node.path;
    if (
      construct.cfnResourceType === 'Custom::AmplifyDynamoDBTable' &&
      path.includes('/Conversation') &&
      path.includes('Table/Default/Default')
    ) {
      construct.addPropertyOverride('timeToLiveSpecification', {
        attributeName: 'ttl',
        enabled: true,
      });
    }

    const createResolver = path.match(
      /\/(Conversation(?:Message)?(?:Analyst|Researcher|Detective))\/MutationCreate(Conversation(?:Message)?(?:Analyst|Researcher|Detective))DataResolverFn\//
    );
    if (
      construct.cfnResourceType === 'AWS::AppSync::FunctionConfiguration' &&
      createResolver &&
      createResolver[1] === createResolver[2]
    ) {
      construct.addPropertyOverride(
        'RequestMappingTemplate',
        conversationCreateRequestTemplate(createResolver[1])
      );
      construct.addDeletionOverride('Properties.RequestMappingTemplateS3Location');
    }
  }
}
