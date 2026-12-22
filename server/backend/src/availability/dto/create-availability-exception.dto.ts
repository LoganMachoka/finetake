import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import {
  IsBoolean,
  IsDateString,
  IsOptional,
  IsString,
  MaxLength,
} from "class-validator";

export class CreateAvailabilityExceptionDto {
  @ApiProperty({ example: "2026-12-24T09:00:00+03:00" })
  @IsDateString()
  startAt: string;

  @ApiProperty({ example: "2026-12-24T17:00:00+03:00" })
  @IsDateString()
  endAt: string;

  @ApiProperty({
    example: false,
    description: "False blocks time; true marks special available time.",
  })
  @IsBoolean()
  isAvailable: boolean;

  @ApiPropertyOptional({ example: "Christmas holiday" })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  reason?: string;
}
