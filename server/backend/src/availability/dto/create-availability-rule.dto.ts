import { ApiProperty } from "@nestjs/swagger";
import { IsBoolean, IsInt, IsOptional, Max, Min } from "class-validator";

export class CreateAvailabilityRuleDto {
  @ApiProperty({
    example: 1,
    description: "0 = Sunday, 1 = Monday, ..., 6 = Saturday",
  })
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek: number;

  @ApiProperty({
    example: 540,
    description: "Start time in minutes after midnight. 540 = 09:00",
  })
  @IsInt()
  @Min(0)
  @Max(1439)
  startMinute: number;

  @ApiProperty({
    example: 1020,
    description: "End time in minutes after midnight. 1020 = 17:00",
  })
  @IsInt()
  @Min(1)
  @Max(1440)
  endMinute: number;

  @ApiProperty({ required: false, default: true })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
