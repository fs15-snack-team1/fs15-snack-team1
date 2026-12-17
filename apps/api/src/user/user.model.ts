import { Field, ID, ObjectType } from '@nestjs/graphql';

@ObjectType()
export class User {
  @Field(() => ID) id!: string;
  @Field() email!: string;
  @Field() nickname!: string;
  @Field() role!: string;
  @Field() preferredCategory!: string;
}
