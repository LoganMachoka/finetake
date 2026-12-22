import { ApiProperty } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsEmail,
  IsIn,
  IsString,
  Length,
  Matches,
  MaxLength,
} from "class-validator";

const lower = ({ value }: { value: unknown }) =>
  typeof value === "string" ? value.trim().toLowerCase() : value;

export class RegisterDto {
  @ApiProperty({ example: "maya@example.com" })
  @Transform(lower)
  @IsEmail()
  @MaxLength(254)
  email: string;

  @ApiProperty({
    minLength: 10,
    description: "Min 10 chars with upper, lower and a digit",
  })
  @IsString()
  @Length(10, 128)
  @Matches(/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: "Password must contain upper, lower case letters and a digit",
  })
  password: string;

  @ApiProperty({
    example: "maya_visuals",
    description: "3-30 chars: a-z, 0-9, underscore",
  })
  @Transform(lower)
  @Matches(/^[a-z0-9_]{3,30}$/, {
    message: "handle must be 3-30 chars of a-z, 0-9 or _",
  })
  handle: string;

  @ApiProperty({ example: "Maya Visuals" })
  @IsString()
  @Length(2, 60)
  displayName: string;

  @ApiProperty({
    enum: ["CUSTOMER", "PHOTOGRAPHER", "EDITOR", "STUDIO"],
    description: "SUPER_ADMIN cannot self-register",
  })
  @IsIn(["CUSTOMER", "PHOTOGRAPHER", "EDITOR", "STUDIO"])
  role: "CUSTOMER" | "PHOTOGRAPHER" | "EDITOR" | "STUDIO";
}

export class LoginDto {
  @ApiProperty()
  @Transform(lower)
  @IsEmail()
  email: string;

  @ApiProperty()
  @IsString()
  @Length(1, 128)
  password: string;
}
